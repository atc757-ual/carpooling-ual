import type { Factor } from '../daily/data/day-factors';
import type { Random } from './population';
import { type RideOffer, scheduledMinOf } from './ride-matcher';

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
  // umbral y solo entonces busca otro viaje. Sin indicarlo, hay gemelo (lo que
  // hace la plataforma)
  hasTwin?: boolean;
}

// Avisos de retraso: cuántos, cuántos pasajeros buscaron otro viaje sin soltar
// su plaza y cuántos lo encontraron (solo esos dejan el suyo)
export interface DelayTally {
  alerts: number;
  searched: number;
  relocated: number;
}

// Los días simulados antes del 16/12/2026 soltaban la plaza antes de buscar
// otro viaje: guardan quiénes la dejaron y, de ellos, quiénes no encontraron
// otro
export interface LegacyDelayTally {
  alerts: number;
  left: number;
  relocated: number;
  stranded: number;
}

export type StoredDelayTally = DelayTally | LegacyDelayTally;

// Quiénes dejaron el viaje: con la regla actual, los que encontraron otro
export function leftOf(tally: StoredDelayTally): number {
  return 'left' in tally ? tally.left : tally.relocated;
}

// Quiénes buscaron otro viaje, o null en los días de la regla anterior
export function searchedOf(tally: StoredDelayTally): number | null {
  return 'searched' in tally ? tally.searched : null;
}

// Pasajeros de viajes con un retraso por encima del umbral y, sumados entre
// ellos, los minutos que esperan en la recogida (el retraso entero si se
// quedan; si se reubican, lo que tardan en enterarse: con gemelo, nada; sin
// él, el umbral) y los que llegan tarde respecto a su viaje original (el
// retraso si se quedan; si se reubican, lo que llega más tarde el otro viaje)
export interface DelayExposure {
  affected: number;
  waitMin: number;
  arrivalDelayMin: number;
}

// Lo que el tramo hace por los retrasos: buscar a un pasajero otro viaje sin
// soltar el suyo, que salga después de enterarse (lostMin después de la salida
// prevista del suyo) y del corte de solicitudes, y subirle a él (devuelve ese
// viaje o null); y después sacarle del viaje que deja
export interface DelayHooks {
  rebook(
    passengerId: string,
    from: RideOffer,
    lostMin: number,
  ): RideOffer | null;
  leave(offer: RideOffer, passengerId: string): void;
}

export interface DelayOutcome {
  tally: DelayTally;
  exposure: DelayExposure;
  // Retraso en minutos de cada viaje con pasajeros, por id del conductor
  delayByDriverId: Map<string, number>;
}

export function emptyDelayExposure(): DelayExposure {
  return { affected: 0, waitMin: 0, arrivalDelayMin: 0 };
}

export function emptyDelayTally(): DelayTally {
  return { alerts: 0, searched: 0, relocated: 0 };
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
// pasajeros reciben el aviso y una parte busca otro viaje sin soltar su plaza,
// como en la plataforma: solo deja el suyo si encuentra otro; si no, se queda
// y espera el retraso entero. La regla es la misma con y sin gemelo, con las
// mismas extracciones del azar: solo cambia cuándo se enteran y, por tanto,
// qué viajes salen aún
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
      settlePassenger(
        passengerId,
        { offer, delayMin, lostMin },
        { settings, random, hooks, tally, exposure },
      );
    }
  }
  return { tally, exposure, delayByDriverId };
}

interface DelayedRide {
  offer: RideOffer;
  delayMin: number;
  // Lo que espera antes de enterarse (0 con el gemelo)
  lostMin: number;
}

interface DelayRun {
  settings: DelaySettings;
  random: Random;
  hooks: DelayHooks;
  tally: DelayTally;
  exposure: DelayExposure;
}

// Un pasajero avisado del retraso: busca otro viaje o no y, si lo encuentra,
// deja el suyo; si no, espera el retraso entero
function settlePassenger(
  passengerId: string,
  { offer, delayMin, lostMin }: DelayedRide,
  { settings, random, hooks, tally, exposure }: DelayRun,
): void {
  const isSearching = random() < settings.leaveRate.value;
  const other = isSearching ? hooks.rebook(passengerId, offer, lostMin) : null;
  tally.searched += isSearching ? 1 : 0;
  if (other === null) {
    exposure.waitMin += delayMin;
    exposure.arrivalDelayMin += delayMin;
    return;
  }
  tally.relocated += 1;
  hooks.leave(offer, passengerId);
  exposure.waitMin += lostMin;
  exposure.arrivalDelayMin += Math.max(
    0,
    scheduledMinOf(other) - scheduledMinOf(offer),
  );
}
