import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Point } from 'typeorm';
import { DriverAvailabilityService } from '../digital-twin/driver-availability.service';
import {
  type CampusParkingSummary,
  CampusParkingsService,
} from '../places/campus-parkings.service';
import {
  EMPTY_TRAVEL_PREFERENCES,
  type TravelPreferences,
} from '../users/travel-preferences';
import { UsersService } from '../users/users.service';
import { VehiclesService } from '../users/vehicles.service';
import type { VehicleRecognitionDetails } from '../users/vehicles.service';
import {
  CANDIDATE_SOURCE,
  type CandidateSource,
  type TripCandidate,
  type TripDirection,
} from './candidate-source';
import {
  scoreCandidates,
  type ScoredMatch,
  type TimeReference,
  type TimeWindow,
} from './compatibility';
import { REQUEST_CUTOFF_MIN } from '../trips/trip-timing';
import { DEFAULT_MARGIN_MIN, SearchTripsDto } from './dto/search-trips.dto';

// Al ir al campus se compara la llegada: la salida puede ser hasta 2 h antes
// (la zona de servicio mide 30 km; sobra para la ruta y el desvío)
const MAX_TRAVEL_MIN = 120;
const MS_PER_MINUTE = 60_000;
// Sin viajes en el rango de Buscar, salen todos los de ese mismo día fuera
// de él (al ir, los que llegan antes; al volver, los que salen después), del
// más cercano al más lejano. Los que ya pasaron el corte de solicitudes no
// salen nunca
const MINUTES_PER_DAY = 24 * 60;
// El día de una hora en Almería (AAAA-MM-DD), no en UTC
const MADRID_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Qué se busca: dónde, en qué sentido, a qué hora (de llegada o de salida) y
// con qué margen. La búsqueda del pasajero y la reubicación tras una
// cancelación lo construyen cada una a su manera
export interface MatchCriteria {
  place: Point;
  campus: Point;
  direction: TripDirection;
  desiredAt: Date;
  timeReference: TimeReference;
  marginMin: number;
  // Intervalo con distinto margen antes y después (sustituye a marginMin)
  window?: TimeWindow;
  seats: number;
}

export interface TripMatch {
  match: ScoredMatch<TripCandidate>;
  driverName: string;
  driverAvatarKey: string | null;
  driverPreferences: TravelPreferences;
  driverRating: number | null;
  vehicle: VehicleRecognitionDetails;
  // Sin viajes en el rango de Buscar: cuánto se sale de él (negativo: antes)
  minutesOutsideRange?: number;
  // El parking al que llega (al ir) o del que sale (al volver); null si ya no
  // hay uno activo en ese punto. Puede no ser el buscado: la búsqueda admite
  // los parkings cercanos (CAMPUS_RADIUS_M)
  campusParking: CampusParkingSummary | null;
}

// Matching (RF-06, RF-07): pide los candidatos a la fuente (CandidateSource)
// y los puntúa con la pieza pura (compatibility.ts). Solo los que encajan,
// del más compatible al menos, con el nombre de cada conductor
@Injectable()
export class MatchingService {
  private readonly logger = new Logger(MatchingService.name);

  constructor(
    @Inject(CANDIDATE_SOURCE)
    private readonly candidateSource: CandidateSource,
    private readonly campusParkingsService: CampusParkingsService,
    private readonly usersService: UsersService,
    private readonly vehiclesService: VehiclesService,
    private readonly driverAvailability: DriverAvailabilityService,
  ) {}

  async search(
    passengerId: string,
    search: SearchTripsDto,
  ): Promise<TripMatch[]> {
    const parking = await this.campusParkingsService.getActive(
      search.parkingId,
    );
    const criteria: MatchCriteria = {
      place: { type: 'Point', coordinates: search.place.coordinates },
      campus: parking.location,
      direction: search.direction,
      desiredAt: search.desiredAt,
      timeReference: search.direction === 'to-campus' ? 'arrival' : 'departure',
      marginMin: search.marginMin ?? DEFAULT_MARGIN_MIN,
      seats: search.seats ?? 1,
    };
    if (search.rangeMin === undefined) {
      return this.findMatches(passengerId, criteria);
    }
    return this.searchRange(passengerId, criteria, search.rangeMin);
  }

  // Buscar con un rango de horas: al campus, de la llegada más temprana a la
  // más tarde (desiredAt); al volver, de la salida más temprana (desiredAt)
  // a la más tarde. Primero lo más cercano a desiredAt y, a igual hora, el de
  // menos desvío. Sin nada en el rango, los más cercanos de ese día: al ir,
  // los que llegan antes (llegar tarde no sirve); al volver, los que salen
  // después (antes aún no ha acabado)
  private async searchRange(
    passengerId: string,
    criteria: MatchCriteria,
    rangeMin: number,
  ): Promise<TripMatch[]> {
    const isArrival = criteria.timeReference === 'arrival';
    const inRange = await this.findMatches(passengerId, {
      ...criteria,
      window: isArrival
        ? { beforeMin: rangeMin, afterMin: 0 }
        : { beforeMin: 0, afterMin: rangeMin },
    });
    if (inRange.length > 0) {
      return inRange.sort(byClosenessThenDetour);
    }
    const sameDay = await this.findMatches(passengerId, {
      ...criteria,
      window: isArrival
        ? { beforeMin: MINUTES_PER_DAY, afterMin: 0 }
        : { beforeMin: 0, afterMin: MINUTES_PER_DAY },
    });
    const day = MADRID_DATE.format(criteria.desiredAt);
    const [rangeStartMin, rangeEndMin] = isArrival
      ? [-rangeMin, 0]
      : [0, rangeMin];
    return sameDay
      .filter(({ match }) => MADRID_DATE.format(match.referenceAt) === day)
      .map((tripMatch) => ({
        ...tripMatch,
        minutesOutsideRange: outsideBy(
          tripMatch.match.timeDifferenceMin,
          rangeStartMin,
          rangeEndMin,
        ),
      }))
      .filter(({ minutesOutsideRange }) =>
        isArrival ? minutesOutsideRange < 0 : minutesOutsideRange > 0,
      )
      .sort(
        (a, b) =>
          Math.abs(a.minutesOutsideRange) - Math.abs(b.minutesOutsideRange) ||
          a.match.candidate.detourMin - b.match.candidate.detourMin,
      );
  }

  // Los viajes que encajan con unos criterios, del más compatible al menos,
  // con el perfil público de cada conductor y su coche
  async findMatches(
    passengerId: string,
    criteria: MatchCriteria,
  ): Promise<TripMatch[]> {
    const { marginMin, seats, desiredAt, timeReference, window } = criteria;
    const { beforeMin, afterMin } = window ?? {
      beforeMin: marginMin,
      afterMin: marginMin,
    };
    const desiredMs = desiredAt.getTime();
    // Comparando la llegada, la salida puede ser hasta MAX_TRAVEL_MIN antes
    const earliestMin =
      beforeMin + (timeReference === 'arrival' ? MAX_TRAVEL_MIN : 0);
    // Los viajes que ya pasaron el corte de solicitudes no se ofrecen: no se
    // podría pedir plaza en ellos
    const cutoffMs = Date.now() + REQUEST_CUTOFF_MIN * MS_PER_MINUTE;

    const candidates = await this.candidateSource.findCandidates({
      passengerId,
      place: criteria.place,
      campus: criteria.campus,
      direction: criteria.direction,
      departureFrom: new Date(
        Math.max(desiredMs - earliestMin * MS_PER_MINUTE, cutoffMs),
      ),
      departureTo: new Date(desiredMs + afterMin * MS_PER_MINUTE),
      ...(timeReference === 'arrival' && {
        arrivalFrom: new Date(desiredMs - beforeMin * MS_PER_MINUTE),
        arrivalTo: new Date(desiredMs + afterMin * MS_PER_MINUTE),
      }),
      timeTarget: desiredAt,
      seats,
    });
    const busyUntil = this.driverAvailability.busyUntil([
      ...new Set(candidates.map(({ driverId }) => driverId)),
    ]);
    const matches = scoreCandidates(withExpectedDelays(candidates, busyUntil), {
      desiredAt,
      timeReference,
      marginMin,
      ...(window !== undefined && { window }),
      seats,
    });
    const [drivers, vehicles, parkings] = await Promise.all([
      this.usersService.getPublicProfiles([
        ...new Set(matches.map(({ candidate }) => candidate.driverId)),
      ]),
      this.vehiclesService.getRecognitionDetails(
        matches.map(({ candidate }) => candidate.vehicleId),
      ),
      this.campusParkingsService.findActiveAt(
        matches.map(({ candidate }) =>
          criteria.direction === 'to-campus'
            ? candidate.destination
            : candidate.origin,
        ),
      ),
    ]);
    return matches.flatMap((match, index) => {
      const vehicle = vehicles.get(match.candidate.vehicleId);
      // El viaje desapareció entre las dos lecturas (p. ej., se borró la cuenta
      // de su conductor con su vehículo): se descarta ese viaje, no la
      // búsqueda entera, y queda en el registro
      if (vehicle === undefined) {
        this.logger.warn(
          `Search skipped trip ${match.candidate.tripId}: vehicle ${match.candidate.vehicleId} is gone`,
        );
        return [];
      }
      const driver = drivers.get(match.candidate.driverId);
      return [
        {
          match,
          driverName: driver?.name ?? '',
          driverAvatarKey: driver?.avatarKey ?? null,
          driverPreferences: driver?.preferences ?? EMPTY_TRAVEL_PREFERENCES,
          driverRating: driver?.driverRating ?? null,
          vehicle,
          campusParking: parkings[index] ?? null,
        },
      ];
    });
  }
}

// Primero lo más cercano a la hora pedida y, a igual hora, el de menos desvío
function byClosenessThenDetour(a: TripMatch, b: TripMatch): number {
  return (
    Math.abs(a.match.timeDifferenceMin) - Math.abs(b.match.timeDifferenceMin) ||
    a.match.candidate.detourMin - b.match.candidate.detourMin
  );
}

// Cuánto se sale una diferencia del rango [startMin, endMin]: 0 dentro,
// negativo antes y positivo después
function outsideBy(
  differenceMin: number,
  startMin: number,
  endMin: number,
): number {
  if (differenceMin < startMin) {
    return differenceMin - startMin;
  }
  return differenceMin > endMin ? differenceMin - endMin : 0;
}

// A cada candidato, lo que puede salir tarde porque su conductor sigue en otro
// viaje que, según el gemelo, termina después de la salida (en minutos, hacia
// arriba); los demás, igual
export function withExpectedDelays(
  candidates: readonly TripCandidate[],
  busyUntil: ReadonlyMap<string, Date>,
): TripCandidate[] {
  return candidates.map((candidate) => {
    const freeAt = busyUntil.get(candidate.driverId);
    const delayMs =
      freeAt === undefined
        ? 0
        : freeAt.getTime() - candidate.departureAt.getTime();
    return delayMs > 0
      ? { ...candidate, expectedDelayMin: Math.ceil(delayMs / MS_PER_MINUTE) }
      : candidate;
  });
}
