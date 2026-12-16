// Solicitud de plaza (recurso SeatRequest de la API). El backend decide el
// estado; la interfaz solo lo refleja (guía, «Solicitud de plaza»)
import { TravelPreferences } from './travel-preferences.model';

// completed: el pasajero se ha bajado (cierre por pasajero)
export type SeatRequestStatus =
  'pending' | 'accepted' | 'rejected' | 'cancelled' | 'expired' | 'completed';

export interface SeatRequest {
  id: string;
  trip: { id: string };
  // Quién la pide (lo ve el conductor)
  passenger: {
    id: string;
    name: string;
    avatarKey?: string | null;
    preferences?: TravelPreferences;
  };
  status: SeatRequestStatus;
  // RF-24: afectado por la cancelación de un viaje en curso (va primero)
  isPriority: boolean;
  // Plazas para el pasajero y sus compañeros (1-4)
  seats: number;
  direction?: 'to-campus' | 'from-campus' | null;
  pickupLocation?: { type: 'Point'; coordinates: [number, number] } | null;
  pickupName?: string | null;
  // Al volver del campus, dónde se baja (null en la ida y en las anteriores)
  dropoffLocation?: { type: 'Point'; coordinates: [number, number] } | null;
  dropoffName?: string | null;
  // La parada en la que sube, si el conductor recoge en paradas
  stopId?: string | null;
  pickupAt?: string | null;
  requestedAt: string;
  answeredAt: string | null;
  cancelledAt: string | null;
  // La matrícula, solo con la solicitud aceptada
  vehiclePlate: string | null;
  // Motivo explicativo de rechazo o cancelación (trip_full, expired, no_show)
  rejectionReason?: string | null;
  // Código numérico de 4 cifras generado para validación al subir
  boardCode?: string | null;
  // Su plaza de un viaje con retraso que esta sustituye: la conserva hasta
  // que le aceptan esta (solo la ve el pasajero)
  replacesRequestId?: string | null;
  // Fecha/hora de subida confirmada
  boardedAt?: string | null;
  // Cuándo se bajó y quién lo marcó («Ha bajado», «He llegado» o el sistema)
  droppedOffAt?: string | null;
  droppedOffBy?: 'driver' | 'passenger' | 'system' | null;
}
