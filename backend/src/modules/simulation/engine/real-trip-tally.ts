import type { RealTripMetrics } from '../real-trip-metrics';
import type { RideOffer } from './ride-matcher';

// Lo que hacen en un tramo los viajes reales de la copia del gemelo (los
// conductores con twinTripId): cuántos se ofrecen, cuántos llevan a alguien y
// a cuántos pasajeros. Un viaje cancelado (S5) no lleva a nadie: sus
// pasajeros vuelven a buscar y, si encuentran plaza, cuentan en su viaje nuevo
export interface RealTripTally {
  realOffered: number;
  realUsed: number;
  realCovered: number;
}

export function realTripTallyOf(offers: readonly RideOffer[]): RealTripTally {
  const real = offers.filter(({ driver }) => driver.twinTripId !== undefined);
  const carrying = real.filter(
    (offer) => !offer.isCancelled && offer.passengerIds.length > 0,
  );
  return {
    realOffered: real.length,
    realUsed: carrying.length,
    realCovered: carrying.reduce(
      (total, offer) => total + offer.passengerIds.length,
      0,
    ),
  };
}

// Lo del día en la réplica: la parte de los tramos cubiertos que llevan los
// viajes reales (0 si no se cubre ninguno)
export function realTripMetricsOf(
  tally: RealTripTally,
  coveredPassengers: number,
): RealTripMetrics {
  return {
    offeredTrips: tally.realOffered,
    usedTrips: tally.realUsed,
    coveredTrips: tally.realCovered,
    coveredSharePct:
      coveredPassengers > 0
        ? Math.round((tally.realCovered / coveredPassengers) * 10000) / 100
        : 0,
  };
}
