import type { Factor } from '../daily/data/day-factors';
import type { Random } from './population';
import type { RideOffer } from './ride-matcher';

// Retrasos de los conductores en la simulación diaria y en la comparación con
// y sin gemelo de S5 (HE2) (supuesto declarado, DP-06; las réplicas de S0–S5
// no los usan). La mayoría sale a su hora y el
// resto con un retraso exponencial de unos minutos, algo mayor con lluvia
export const ON_TIME_SHARE = 0.7;
export const MEAN_DELAY_MIN = 4;
export const MEAN_RAINY_DELAY_MIN = 6;
export const MAX_DELAY_MIN = 30;

// Los retrasos usan su propio azar (la semilla del día cambiada), para no
// mover las extracciones de la población
export const DELAY_SEED_MASK = 0x5eed;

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
  // Sin gemelo (HE2), nadie avisa: el pasajero espera en la recogida hasta el
  // umbral y, si deja el viaje, busca otro con ese margen de menos. Sin
  // indicarlo, hay gemelo (lo que hace la plataforma)
  hasTwin?: boolean;
}

// Avisos de retraso: cuántos, cuántos pasajeros dejaron el viaje y de ellos
// cuántos encontraron otro o se quedaron sin plaza
export interface DelayTally {
  alerts: number;
  left: number;
  relocated: number;
  stranded: number;
}

// Pasajeros de viajes con un retraso por encima del umbral y los minutos que
// esperan en la recogida: el retraso entero si se quedan y, si lo dejan, lo
// que tardan en enterarse (con gemelo, nada; sin él, el umbral)
export interface DelayExposure {
  affected: number;
  waitMin: number;
}

// Lo que el tramo hace por los retrasos: sacar a un pasajero de su viaje y
// buscarle otro (sin volver al que deja) con su margen horario menos lostMin;
// true si lo encuentra
export interface DelayHooks {
  leave(offer: RideOffer, passengerId: string): void;
  rebook(passengerId: string, from: RideOffer, lostMin: number): boolean;
}

export interface DelayOutcome {
  tally: DelayTally;
  exposure: DelayExposure;
  // Retraso en minutos de cada viaje con pasajeros, por id del conductor
  delayByDriverId: Map<string, number>;
  // Quienes dejaron el viaje y no encontraron otro
  strandedIds: string[];
}

export function emptyDelayExposure(): DelayExposure {
  return { affected: 0, waitMin: 0 };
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
// misma regla que en la plataforma (PR B del gemelo, #471 y #472). Sin gemelo,
// las mismas extracciones del azar: solo cambia cuándo se enteran
export function applyDelays(
  offers: readonly RideOffer[],
  {
    settings,
    random,
    hooks,
  }: { settings: DelaySettings; random: Random; hooks: DelayHooks },
): DelayOutcome {
  const tally = emptyDelayTally();
  const exposure = emptyDelayExposure();
  const hasTwin = settings.hasTwin ?? true;
  const lostMin = hasTwin ? 0 : settings.thresholdMin;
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
    exposure.affected += offer.passengerIds.length;
    tally.alerts += hasTwin ? offer.passengerIds.length : 0;
    // leave() cambia offer.passengerIds por una lista nueva: se recorre la de
    // antes sin copiarla
    for (const passengerId of offer.passengerIds) {
      if (random() >= settings.leaveRate.value) {
        exposure.waitMin += delayMin;
        continue;
      }
      exposure.waitMin += lostMin;
      tally.left += 1;
      hooks.leave(offer, passengerId);
      if (hooks.rebook(passengerId, offer, lostMin)) {
        tally.relocated += 1;
      } else {
        tally.stranded += 1;
        strandedIds.push(passengerId);
      }
    }
  }
  return { tally, exposure, delayByDriverId, strandedIds };
}
