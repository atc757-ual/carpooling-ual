import type { Commuter } from './population';
import { findRide, type RideOffer } from './ride-matcher';

// Por qué una solicitud se quedó sin plaza: había un viaje compatible pero
// lleno, lo había fuera de su margen horario o no había ninguno
export type UnmatchedReason = 'no_seats' | 'out_of_window' | 'no_driver';
export type UnmatchedByReason = Record<UnmatchedReason, number>;

const WHOLE_DAY_MIN = 24 * 60;

export function emptyUnmatchedByReason(): UnmatchedByReason {
  return { no_seats: 0, out_of_window: 0, no_driver: 0 };
}

// Se repite la búsqueda sin azar y sin tocar las ofertas: primero con una
// plaza libre en cada viaje lleno y después, además, sin margen horario
export function unmatchedReasonOf(
  passenger: Commuter,
  offers: readonly RideOffer[],
  detourWeight?: number,
): UnmatchedReason {
  const withSeats = offers.map((offer) =>
    offer.free > 0 ? offer : { ...offer, free: 1 },
  );
  if (findRide(passenger, withSeats, detourWeight) !== null) {
    return 'no_seats';
  }
  const anyTime = { ...passenger, windowMin: WHOLE_DAY_MIN };
  return findRide(anyTime, withSeats, detourWeight) === null
    ? 'no_driver'
    : 'out_of_window';
}
