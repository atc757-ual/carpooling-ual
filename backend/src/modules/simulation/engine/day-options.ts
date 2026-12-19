import {
  applyDelays,
  type DelayExposure,
  type DelayHooks,
  type DelaySettings,
  type DelayTally,
} from './delays';
import type { Commuter, Random } from './population';
import { REQUEST_CUTOFF_MIN } from '../../trips/trip-timing';
import {
  departureMinOf,
  findRide,
  type RideMatch,
  type Leg,
  type RideOffer,
} from './ride-matcher';
import { type SimulatedTripRecord, tripRecordsOf } from './trip-log';
import { type UnmatchedByReason, unmatchedReasonOf } from './unmatched-reasons';

// Lo que añaden a un día la simulación diaria y la comparación con y sin
// gemelo (HE2); sin opciones, el día es el de siempre (mismas extracciones
// del azar: las réplicas de S0–S5 no cambian)
export interface DayOptions {
  // Se rellena con cada viaje simulado
  tripLog?: SimulatedTripRecord[];
  // Se rellena con el motivo de cada solicitud sin plaza
  unmatchedByReason?: UnmatchedByReason;
  // Retrasos, con su propio azar para no mover el de la población
  delays?: { settings: DelaySettings; random: Random };
  // Se suman los afectados por los retrasos y su espera en la recogida
  delayExposure?: DelayExposure;
  // Se cuentan los emparejados que llegan (ida) o salen (vuelta) antes, a la
  // hora o después de la deseada: solo para medir, no cambia el día
  timeOffsets?: Record<Leg, TimeOffsetTally>;
}

export interface TimeOffsetTally {
  before: number;
  onTime: number;
  after: number;
}

export function emptyTimeOffsetTally(): TimeOffsetTally {
  return { before: 0, onTime: 0, after: 0 };
}

export function tallyTimeOffset(
  tally: TimeOffsetTally,
  timeDifferenceMin: number,
): void {
  if (timeDifferenceMin < 0) tally.before += 1;
  else if (timeDifferenceMin > 0) tally.after += 1;
  else tally.onTime += 1;
}

// Lo que el tramo pone para los retrasos: sus ofertas y pasajeros, el peso
// del desvío y cómo subir a alguien a un viaje (y registrarlo en el gemelo)
interface LegAccess {
  offers: readonly RideOffer[];
  passengers: readonly Commuter[];
  detourWeight: number;
  board(passenger: Commuter, match: RideMatch): void;
  // Saca a un pasajero de su viaje en el gemelo
  unboard(offer: RideOffer, passengerId: string): void;
}

export interface DelayedLeg {
  tally: DelayTally | null;
  delayByDriverId: ReadonlyMap<string, number>;
}

// Quien busca otro viaje lo hace sin soltar el suyo y solo entre los que aún
// admiten solicitudes cuando se entera: los que salen al menos
// REQUEST_CUTOFF_MIN después (el corte de la plataforma). Se entera lostMin
// después de la salida prevista del suyo (con gemelo, 0; sin él, el umbral).
// Con plaza en otro, deja el suyo; su recogida se queda en la ruta: el desvío
// del viaje no se recalcula
function delayHooksOf(leg: LegAccess): DelayHooks {
  const byId = new Map(
    leg.passengers.map((passenger) => [passenger.id, passenger]),
  );
  return {
    leave(offer, passengerId) {
      offer.passengerIds = offer.passengerIds.filter(
        (id) => id !== passengerId,
      );
      offer.free += 1;
      leg.unboard(offer, passengerId);
    },
    rebook(passengerId, from, lostMin) {
      const passenger = byId.get(passengerId);
      if (passenger === undefined) {
        return null;
      }
      const earliestMin = departureMinOf(from) + lostMin + REQUEST_CUTOFF_MIN;
      const others = leg.offers.filter(
        (offer) => offer !== from && departureMinOf(offer) >= earliestMin,
      );
      const match = findRide(passenger, others, leg.detourWeight);
      if (match === null) {
        return null;
      }
      leg.board(passenger, match);
      return match.offer;
    },
  };
}

export function runDelays(options: DayOptions, leg: LegAccess): DelayedLeg {
  const { delays } = options;
  if (delays === undefined) {
    return { tally: null, delayByDriverId: new Map() };
  }
  const outcome = applyDelays(leg.offers, {
    settings: delays.settings,
    random: delays.random,
    hooks: delayHooksOf(leg),
  });
  if (options.delayExposure) {
    options.delayExposure.affected += outcome.exposure.affected;
    options.delayExposure.waitMin += outcome.exposure.waitMin;
    options.delayExposure.arrivalDelayMin += outcome.exposure.arrivalDelayMin;
  }
  return { tally: outcome.tally, delayByDriverId: outcome.delayByDriverId };
}

// Registro de la simulación diaria: cada viaje y el motivo de cada solicitud
// sin plaza (sin azar)
export function recordLeg(
  options: DayOptions,
  {
    offers,
    unmatched,
    detourWeight,
    copiedIds,
    delayed,
  }: {
    offers: readonly RideOffer[];
    unmatched: readonly Commuter[];
    detourWeight: number;
    copiedIds: ReadonlySet<string>;
    delayed: DelayedLeg;
  },
): void {
  const { tripLog, unmatchedByReason } = options;
  tripLog?.push(
    ...tripRecordsOf(offers, {
      copiedIds,
      delayByDriverId: delayed.delayByDriverId,
    }),
  );
  if (unmatchedByReason === undefined) {
    return;
  }
  for (const passenger of unmatched) {
    unmatchedByReason[unmatchedReasonOf(passenger, offers, detourWeight)] += 1;
  }
}

// Suma los retrasos de la ida y la vuelta
export function sumDelays(tallies: readonly (DelayTally | null)[]): DelayTally {
  const add = (pick: (tally: DelayTally) => number): number =>
    tallies.reduce((total, tally) => total + (tally ? pick(tally) : 0), 0);
  return {
    alerts: add((tally) => tally.alerts),
    searched: add((tally) => tally.searched),
    relocated: add((tally) => tally.relocated),
  };
}
