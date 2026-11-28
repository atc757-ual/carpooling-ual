import type { TripTwin } from './trip-twin';

const MINUTE_MS = 60_000;

// Hasta cuándo estará ocupado cada conductor con el viaje que lleva en curso:
// la hora de su última posición más lo que OSRM calculó que le falta hasta el
// destino. Solo los de driverIds y solo con posición (sin ella no se sabe).
// Pura: la usa Buscar para avisar de que un viaje puede salir tarde (PR C)
export function driversBusyUntil(
  trips: Iterable<TripTwin>,
  driverIds: ReadonlySet<string>,
): Map<string, Date> {
  const busyUntil = new Map<string, Date>();
  for (const trip of trips) {
    const { driverId, positionAt, remainingMin } = trip;
    if (
      trip.status !== 'in_progress' ||
      driverId === null ||
      !driverIds.has(driverId) ||
      positionAt === null ||
      remainingMin === null
    ) {
      continue;
    }
    busyUntil.set(
      driverId,
      new Date(positionAt.getTime() + remainingMin * MINUTE_MS),
    );
  }
  return busyUntil;
}
