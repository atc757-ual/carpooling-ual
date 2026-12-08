import type { TwinPoint } from '../../digital-twin/model/twin-event';
import type {
  SystemTwinSnapshot,
  TripTwinState,
} from '../../digital-twin/model/twin-snapshot';
import type { ScenarioConfig } from '../scenario-config';
import type { Driver, PlanePoint, Population } from './population';
import { Leg, travelMin } from './ride-matcher';

// Paso 2b del gemelo digital (28/11/2026, decidido con el autor el
// 05/12/2026): los viajes abiertos de la copia del gemelo vivo se ofrecen a los
// pasajeros simulados. Cómo se combinan con los del generador lo elige el
// escenario (parameters.twinOffers):
// - 'replace' (por defecto): cada viaje real ocupa el lugar del conductor del
//   generador más cercano en hora en ese tramo; la oferta total no cambia y la
//   copia aporta dónde y cuándo salen de verdad;
// - 'add': se suman como conductores fuera de la población (su coche existe en
//   S0 y en el escenario, así que no se cuenta);
// - 'off': no se ofrecen (la réplica parte de la copia, pero no la usa).
export type TwinOffersMode = 'replace' | 'add' | 'off';

const TWIN_OFFERS_MODES: ReadonlySet<string> = new Set([
  'replace',
  'add',
  'off',
]);

// El campus (el origen del plano del motor) y lo que se considera «en el
// campus»: los parkings de la UAL están a menos de 1 km de este punto
export const CAMPUS_LON_LAT: readonly [number, number] = [-2.4052, 36.83];
const CAMPUS_RADIUS_KM = 1.5;
const KM_PER_DEGREE = 111.32;

// Los viajes que la plataforma va a servir: publicados o confirmados que salen
// en las 24 h siguientes a la copia (los que ya están en curso salieron)
const OFFERED_STATUSES: ReadonlySet<string> = new Set([
  'published',
  'confirmed',
]);
const WINDOW_MS = 24 * 60 * 60 * 1000;
const TIME_ZONE = 'Europe/Madrid';

// Un viaje de la copia, listo para la réplica
export interface TwinTrip {
  tripId: string;
  leg: Leg;
  origin: PlanePoint;
  // Hora de salida, en minutos del día (hora de Madrid)
  departureMin: number;
  // La hora del tramo, como la de los conductores del generador: la llegada
  // estimada al campus a la ida y la salida a la vuelta
  legMin: number;
  freeSeats: number;
}

export function twinOffersModeOf(
  parameters: Record<string, unknown>,
): TwinOffersMode {
  const mode = parameters.twinOffers;
  return typeof mode === 'string' && TWIN_OFFERS_MODES.has(mode)
    ? (mode as TwinOffersMode)
    : 'replace';
}

// De longitud y latitud a km respecto al campus (proyección equirrectangular:
// basta a la escala de la provincia)
export function toPlanePoint([longitude, latitude]: readonly [
  number,
  number,
]): PlanePoint {
  const [campusLongitude, campusLatitude] = CAMPUS_LON_LAT;
  const cosLatitude = Math.cos((campusLatitude * Math.PI) / 180);
  return {
    x: (longitude - campusLongitude) * KM_PER_DEGREE * cosLatitude,
    y: (latitude - campusLatitude) * KM_PER_DEGREE,
  };
}

function isOnCampus(point: TwinPoint | null): boolean {
  if (point === null) {
    return false;
  }
  const { x, y } = toPlanePoint(point.coordinates);
  return Math.hypot(x, y) <= CAMPUS_RADIUS_KM;
}

const minuteFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function minuteOfDay(isoDate: string): number {
  const parts = minuteFormat.formatToParts(new Date(isoDate));
  const value = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return value('hour') * 60 + value('minute');
}

// El sentido del viaje según el extremo que cae en el campus (null si ninguno)
function legOf(trip: TripTwinState): Leg | null {
  if (isOnCampus(trip.route.destination)) {
    return 'to-campus';
  }
  return isOnCampus(trip.route.origin) ? 'from-campus' : null;
}

function isServed(trip: TripTwinState, takenAtMs: number): boolean {
  if (trip.status === null || !OFFERED_STATUSES.has(trip.status)) {
    return false;
  }
  if (trip.departureAt === null || trip.availableSeats <= 0) {
    return false;
  }
  const departureMs = Date.parse(trip.departureAt);
  return departureMs >= takenAtMs && departureMs < takenAtMs + WINDOW_MS;
}

// Los viajes de la copia que se pueden ofrecer, con su tramo, su origen en el
// plano, su hora y sus plazas libres (las aceptadas ya están ocupadas)
export function twinTripsOf(snapshot: SystemTwinSnapshot | null): TwinTrip[] {
  if (snapshot === null) {
    return [];
  }
  const takenAtMs = Date.parse(snapshot.takenAt);
  const trips: TwinTrip[] = [];
  for (const trip of snapshot.trips) {
    const leg = legOf(trip);
    // En el motor, el origen es siempre «casa»: a la vuelta, el destino
    const home =
      leg === 'to-campus' ? trip.route.origin : trip.route.destination;
    if (leg === null || home === null || !isServed(trip, takenAtMs)) {
      continue;
    }
    const origin = toPlanePoint(home.coordinates);
    const departureMin = minuteOfDay(trip.departureAt as string);
    trips.push({
      tripId: trip.id,
      leg,
      origin,
      departureMin,
      legMin:
        leg === 'to-campus'
          ? Math.round(departureMin + travelMin(origin, { x: 0, y: 0 }))
          : departureMin,
      freeSeats: trip.availableSeats,
    });
  }
  return trips;
}

// La hora del tramo de un conductor: la de llegada a la ida y la de salida a
// la vuelta
export function legMinuteOf(commuter: Driver, leg: Leg): number {
  return leg === 'to-campus'
    ? commuter.desiredArrivalMin
    : commuter.desiredDepartureMin;
}

// El conductor que sale como el viaje real: desde su origen, a su hora y con
// sus plazas libres
function asTwinDriver(base: Driver, trip: TwinTrip): Driver {
  const isToCampus = trip.leg === 'to-campus';
  return {
    ...base,
    origin: trip.origin,
    desiredArrivalMin: isToCampus ? trip.legMin : base.desiredArrivalMin,
    desiredDepartureMin: isToCampus ? base.desiredDepartureMin : trip.legMin,
    seats: trip.freeSeats,
    twinTripId: trip.tripId,
  };
}

// 'replace': cada viaje real ocupa el lugar del conductor libre más cercano en
// hora (el primero si empatan); sin conductores libres, el viaje no entra
export function replaceDrivers(
  drivers: readonly Driver[],
  { trips, leg }: { trips: readonly TwinTrip[]; leg: Leg },
): Driver[] {
  const result = [...drivers];
  const replaced = new Set<number>();
  for (const trip of trips.filter((candidate) => candidate.leg === leg)) {
    const best = closestFreeIndex(result, { trip, leg, replaced });
    if (best >= 0) {
      replaced.add(best);
      result[best] = asTwinDriver(result[best], trip);
    }
  }
  return result;
}

// El conductor aún no sustituido cuya hora del tramo está más cerca de la
// del viaje real (-1 si no queda ninguno)
function closestFreeIndex(
  drivers: readonly Driver[],
  {
    trip,
    leg,
    replaced,
  }: { trip: TwinTrip; leg: Leg; replaced: ReadonlySet<number> },
): number {
  let best = -1;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const [index, driver] of drivers.entries()) {
    const gap = Math.abs(legMinuteOf(driver, leg) - trip.legMin);
    if (!replaced.has(index) && gap < bestGap) {
      best = index;
      bestGap = gap;
    }
  }
  return best;
}

// 'add': un conductor por viaje real, con el identificador del viaje de la
// copia (la réplica lo reconoce y no cuenta su coche)
export function twinDrivers(
  trips: readonly TwinTrip[],
  { leg, windowMin }: { leg: Leg; windowMin: number },
): Driver[] {
  return trips
    .filter((trip) => trip.leg === leg)
    .map((trip) =>
      asTwinDriver(
        {
          id: trip.tripId,
          origin: trip.origin,
          desiredArrivalMin: trip.departureMin,
          desiredDepartureMin: trip.departureMin,
          windowMin,
          seats: trip.freeSeats,
        },
        trip,
      ),
    );
}

// Los conductores que ofrecen viaje en un tramo y la población con la que se
// cuentan los coches: con 'replace', los viajes de la copia ocupan el lugar de
// conductores del generador, que se cuentan como siempre; con 'add', se suman
// fuera de la población (su coche no se cuenta)
export function legDriversOf(
  leg: Leg,
  {
    population,
    config,
    trips,
  }: {
    population: Population;
    config: ScenarioConfig;
    trips: readonly TwinTrip[];
  },
): { drivers: Driver[]; tallied: Population } {
  const mode = twinOffersModeOf(config.parameters);
  if (mode === 'replace' && trips.length > 0) {
    const replaced = replaceDrivers(population.drivers, { trips, leg });
    return { drivers: replaced, tallied: { ...population, drivers: replaced } };
  }
  if (mode === 'add' && population.passengers.length > 0) {
    const extra = twinDrivers(trips, { leg, windowMin: config.timeWindowMin });
    return { drivers: [...population.drivers, ...extra], tallied: population };
  }
  return { drivers: population.drivers, tallied: population };
}
