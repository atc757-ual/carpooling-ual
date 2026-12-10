import type { Factor } from '../daily/data/day-factors';
import type { Random } from './population';
import type { RideOffer } from './ride-matcher';

// Retrasos de los conductores en la simulación diaria (supuesto declarado,
// DP-06; las réplicas de S0–S5 no los usan). La mayoría sale a su hora y el
// resto con un retraso exponencial de unos minutos, algo mayor con lluvia
export const ON_TIME_SHARE = 0.7;
export const MEAN_DELAY_MIN = 4;
export const MEAN_RAINY_DELAY_MIN = 6;
export const MAX_DELAY_MIN = 30;

// Parte de los pasajeros avisados que deja el viaje y busca otro (supuesto)
export const LEAVE_RATE: Factor = {
  value: 0.3,
  source: null,
  isAssumption: true,
};

export interface DelaySettings {
  // El umbral real de la plataforma (Ajustes → «Avisos del viaje»)
  thresholdMin: number;
  isRainy: boolean;
  leaveRate: Factor;
}

// Avisos de retraso: cuántos, cuántos pasajeros dejaron el viaje y de ellos
// cuántos encontraron otro o se quedaron sin plaza
export interface DelayTally {
  alerts: number;
  left: number;
  relocated: number;
  stranded: number;
}

// Lo que el tramo hace por los retrasos: sacar a un pasajero de su viaje y
// buscarle otro (sin volver al que deja); true si lo encuentra
export interface DelayHooks {
  leave(offer: RideOffer, passengerId: string): void;
  rebook(passengerId: string, from: RideOffer): boolean;
}

export interface DelayOutcome {
  tally: DelayTally;
  // Retraso en minutos de cada viaje con pasajeros, por id del conductor
  delayByDriverId: Map<string, number>;
  // Quienes dejaron el viaje y no encontraron otro
  strandedIds: string[];
}

export function emptyDelayTally(): DelayTally {
  return { alerts: 0, left: 0, relocated: 0, stranded: 0 };
}

export function sampleDelayMin(random: Random, isRainy: boolean): number {
  if (random() < ON_TIME_SHARE) {
    return 0;
  }
  const mean = isRainy ? MEAN_RAINY_DELAY_MIN : MEAN_DELAY_MIN;
  const minutes = -mean * Math.log(1 - random());
  return Math.min(MAX_DELAY_MIN, Math.round(minutes));
}

// Cada viaje con pasajeros recibe su retraso; por encima del umbral, sus
// pasajeros reciben el aviso y una parte deja el viaje y busca otro, con la
// misma regla que en la plataforma (PR B del gemelo, #471 y #472)
export function applyDelays(
  offers: readonly RideOffer[],
  {
    settings,
    random,
    hooks,
  }: { settings: DelaySettings; random: Random; hooks: DelayHooks },
): DelayOutcome {
  const tally = emptyDelayTally();
  const delayByDriverId = new Map<string, number>();
  const strandedIds: string[] = [];
  const delayed = offers.filter(
    (offer) => !offer.isCancelled && offer.passengerIds.length > 0,
  );
  for (const offer of delayed) {
    const delayMin = sampleDelayMin(random, settings.isRainy);
    delayByDriverId.set(offer.driver.id, delayMin);
    if (delayMin <= settings.thresholdMin) {
      continue;
    }
    // leave() cambia offer.passengerIds por una lista nueva: se recorre la de
    // antes sin copiarla
    for (const passengerId of offer.passengerIds) {
      tally.alerts += 1;
      if (random() >= settings.leaveRate.value) {
        continue;
      }
      tally.left += 1;
      hooks.leave(offer, passengerId);
      if (hooks.rebook(passengerId, offer)) {
        tally.relocated += 1;
      } else {
        tally.stranded += 1;
        strandedIds.push(passengerId);
      }
    }
  }
  return { tally, delayByDriverId, strandedIds };
}
