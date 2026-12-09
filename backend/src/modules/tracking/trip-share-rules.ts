import { createHash, randomBytes } from 'node:crypto';
import type { SeatRequest } from '../requests/entities/seat-request.entity';
import type { Trip } from '../trips/entities/trip.entity';
import type { TripStatus } from '../trips/trip-status';

// Reglas puras del viaje compartido en directo (sin base de datos, para
// probarlas solas)

const MINUTE_MS = 60 * 1000;

// Bytes aleatorios del enlace: 32 (256 bits), imposible de adivinar
const TOKEN_BYTES = 32;
// 32 bytes en base64url, sin relleno
const TOKEN_PATTERN = /^[\w-]{43}$/;

// Desde que hay plaza aceptada (confirmado) hasta que termina (en curso)
export const SHAREABLE_TRIP_STATUSES: ReadonlySet<TripStatus> = new Set([
  'confirmed',
  'in_progress',
]);

export type SharedPassengerState = 'waiting' | 'on_board';

export function generateShareToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

// Solo se guarda la huella del enlace: quien lea la base de datos no puede
// abrir el viaje compartido
export function hashShareToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isWellFormedShareToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

// ¿El enlace aún enseña el viaje? Solo mientras el viaje está confirmado o en
// curso y el pasajero sigue con su plaza: se apaga al terminar o cancelarse el
// viaje y cuando el pasajero se baja o deja la plaza (decidido el 09/12/2026:
// sin «Dejar de compartir», la privacidad la da que el enlace dure lo justo)
export function isSharedTripVisible(
  trip: Pick<Trip, 'status'>,
  request: Pick<SeatRequest, 'status'> | null,
): boolean {
  return (
    request?.status === 'accepted' && SHAREABLE_TRIP_STATUSES.has(trip.status)
  );
}

export function toSharedPassengerState(
  boardedAt: Date | null,
): SharedPassengerState {
  return boardedAt === null ? 'waiting' : 'on_board';
}

// Llegada estimada: con la posición del coche, lo que queda desde ella; sin
// ella, la salida (o el inicio) más la duración de la ruta
export function estimateSharedArrival(
  trip: Pick<Trip, 'startedAt' | 'departureAt'>,
  position: { recordedAt: Date; remainingMin: number } | null,
  routeDurationMin: number | null,
): Date | null {
  if (position !== null) {
    return new Date(
      position.recordedAt.getTime() + position.remainingMin * MINUTE_MS,
    );
  }
  if (routeDurationMin === null) {
    return null;
  }
  const start = trip.startedAt ?? trip.departureAt;
  return new Date(start.getTime() + routeDurationMin * MINUTE_MS);
}
