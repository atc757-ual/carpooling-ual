// Estado del gemelo vivo (GET /api/admin/digital-twin)
export interface DigitalTwinState {
  trips: {
    published: number;
    confirmed: number;
    in_progress: number;
    finished: number;
    cancelled: number;
    // Sin pasajeros al llegar el corte
    expired: number;
  };
  vehicles: { idle: number; scheduled: number; on_trip: number };
  users: {
    active: number;
    deactivated: number;
    drivers: number;
    passengers: number;
    inDriverMode: number;
  };
  passengersOnBoard: number;
  // false mientras reproduce los eventos desde el principio
  isLive: boolean;
  lastSequence: number;
  appliedEvents: number;
  duplicateEvents: number;
  unsupportedEvents: number;
  lastEventAt: string | null;
  syncedAt: string | null;
  lag: {
    samples: number;
    lastMs: number | null;
    p95Ms: number | null;
    maxMs: number | null;
    // Las últimas 60 muestras, de la más antigua a la más reciente
    recentMs: number[];
  };
  activity: TwinActivity;
}

// Los gemelos de entidad que cambian con un evento
export type TwinKind = 'trip' | 'vehicle' | 'user';

// Lo que hace la plataforma con lo que le dice el gemelo (ciclo de vuelta)
export type TwinAction = 'delay_notice' | 'seat_released';

export interface TwinActivityEntry {
  at: string;
  // Null en las acciones, que no son eventos
  sequence: number | null;
  // El tipo del evento, o trip_delayed en un aviso de retraso
  type: string;
  tripId: string | null;
  twins: TwinKind[];
  action: TwinAction | null;
  // A cuántos pasajeros se avisó (solo en delay_notice)
  count: number | null;
}

// Lo que ha hecho el gemelo vivo desde que arrancó el servidor
export interface TwinActivity {
  startedAt: string;
  delayNotices: number;
  seatsReleased: number;
  // Las últimas 20, la más reciente primero
  recent: TwinActivityEntry[];
}

interface TwinPoint {
  type: 'Point';
  coordinates: [number, number];
}

// El gemelo de un viaje (GET /api/admin/digital-twin/trips/:id)
export interface TripTwinState {
  id: string;
  status: string | null;
  departureAt: string | null;
  offeredSeats: number;
  availableSeats: number;
  passengersOnBoard: number;
  position: TwinPoint | null;
  positionAt: string | null;
  route: {
    origin: TwinPoint | null;
    destination: TwinPoint | null;
    stops: { id: string; order: number; name: string | null; point: TwinPoint | null }[];
    pickups: {
      requestId: string;
      point: TwinPoint | null;
      pickupAt: string | null;
      isBoarded: boolean;
    }[];
    track: { type: 'LineString'; coordinates: [number, number][] } | null;
    trackPoints: number;
    travelledKm: number;
  };
  // Con el viaje en curso, cuándo estima el gemelo que llegará a cada recogida
  pickupEstimates: { requestId: string; pickupAt: string; estimatedAt: string; delayMin: number }[];
  // Desde cuántos minutos de retraso se avisa al pasajero (Ajustes)
  delayThresholdMin: number;
  updatedAt: string | null;
}
