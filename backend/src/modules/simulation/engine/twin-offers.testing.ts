import type { TwinPoint } from '../../digital-twin/model/twin-event';
import type {
  SystemTwinSnapshot,
  TripTwinState,
} from '../../digital-twin/model/twin-snapshot';

export const TAKEN_AT = '2026-12-04T18:00:00.000Z';

const point = (longitude: number, latitude: number): TwinPoint => ({
  type: 'Point',
  coordinates: [longitude, latitude],
});

// En el campus (a unos 400 m del punto de referencia) y en Roquetas de Mar
export const CAMPUS_PARKING = point(-2.41, 36.83);
export const ROQUETAS = point(-2.61, 36.76);

// Un viaje abierto de la copia (seudonimizado, como la deja protectSnapshot)
export function copiedTrip(
  overrides: Partial<TripTwinState> & { id: string },
): TripTwinState {
  return {
    driverId: 'usuario-1',
    vehicleId: 'vehiculo-1',
    status: 'published',
    departureAt: '2026-12-05T07:30:00.000Z',
    offeredSeats: 3,
    availableSeats: 3,
    startedAt: null,
    finishedAt: null,
    finishDistanceM: null,
    position: null,
    positionAt: null,
    remainingKm: null,
    remainingMin: null,
    requests: [],
    route: {
      origin: ROQUETAS,
      destination: CAMPUS_PARKING,
      stops: [],
      track: [],
      trackPoints: 0,
      travelledKm: 0,
    },
    updatedAt: TAKEN_AT,
    ...overrides,
  };
}

export function snapshotWith(trips: TripTwinState[]): SystemTwinSnapshot {
  return {
    version: 1,
    takenAt: TAKEN_AT,
    lastSequence: 100,
    lastEventAt: TAKEN_AT,
    trips,
    vehicles: [],
    users: [],
  };
}
