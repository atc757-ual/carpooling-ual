import {
  applyDelays,
  type DelayExposure,
  type DelayHooks,
  type DelaySettings,
  type DelayTally,
} from './delays';
import type { Commuter, Random } from './population';
import { findRide, type RideMatch, type RideOffer } from './ride-matcher';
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
  // Quienes dejaron el viaje por el retraso y no encontraron otro
  stranded: Commuter[];
}

// Quien deja el viaje sale de él y busca otro entre los demás. Su recogida se
// queda en la ruta: el desvío del viaje no se recalcula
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
        return false;
      }
      const others = leg.offers.filter((offer) => offer !== from);
      // Lo que ha esperado sin saberlo ya no le sirve de margen
      const searcher = {
        ...passenger,
        windowMin: Math.max(0, passenger.windowMin - lostMin),
      };
      const match = findRide(searcher, others, leg.detourWeight);
      if (match === null) {
        return false;
      }
      leg.board(passenger, match);
      return true;
    },
  };
}

export function runDelays(options: DayOptions, leg: LegAccess): DelayedLeg {
  const { delays } = options;
  if (delays === undefined) {
    return { tally: null, delayByDriverId: new Map(), stranded: [] };
  }
  const outcome = applyDelays(leg.offers, {
    settings: delays.settings,
    random: delays.random,
    hooks: delayHooksOf(leg),
  });
  if (options.delayExposure) {
    options.delayExposure.affected += outcome.exposure.affected;
    options.delayExposure.waitMin += outcome.exposure.waitMin;
  }
  const strandedIds = new Set(outcome.strandedIds);
  return {
    tally: outcome.tally,
    delayByDriverId: outcome.delayByDriverId,
    stranded: leg.passengers.filter((p) => strandedIds.has(p.id)),
  };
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
    left: add((tally) => tally.left),
    relocated: add((tally) => tally.relocated),
    stranded: add((tally) => tally.stranded),
  };
}
