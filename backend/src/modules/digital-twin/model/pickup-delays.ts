import { straightLineKm } from '../../../shared/geo/straight-line-km';
import type { TripTwin } from './trip-twin';

const MINUTE_MS = 60_000;
// Lo que la carretera alarga la línea recta (el mismo que las métricas)
export const ROAD_FACTOR = 1.3;
// Si no se puede sacar la velocidad del conductor (sin lo que le queda o con
// 0 min), la media por ciudad de la simulación
export const FALLBACK_SPEED_KMH = 40;
// Velocidades fuera de esto no son creíbles (p. ej. justo al llegar, con
// 0,1 km en 1 min redondeado): se acotan
const MIN_SPEED_KMH = 10;
const MAX_SPEED_KMH = 90;

// Un pasajero que va a esperar al conductor más que el umbral
export interface PickupDelay {
  requestId: string;
  passengerId: string;
  // Cuándo se estima que llegará el conductor a su recogida
  estimatedAt: Date;
  // Minutos de más sobre la hora de recogida prevista
  delayMin: number;
}

// La estimación del gemelo para una recogida que falta: cuándo se prevía y
// cuándo se estima que llegará el conductor
export interface PickupEstimate extends PickupDelay {
  pickupAt: Date;
}

// Ciclo de vuelta del gemelo (PR B): con la última posición del conductor,
// la hora estimada de llegada a cada recogida que falta. Sin llamadas a OSRM
// (pura, también en la simulación): la distancia, en línea recta por el
// factor de la carretera, y la velocidad, la de lo que OSRM calculó hasta el
// destino con esa posición
export function estimatePickups(trip: TripTwin): PickupEstimate[] {
  if (trip.status !== 'in_progress' || trip.position === null) {
    return [];
  }
  const { coordinates } = trip.position;
  const positionAt = trip.positionAt?.getTime() ?? 0;
  const speedKmPerMin = driverSpeedKmh(trip) / 60;
  const estimates: PickupEstimate[] = [];
  for (const pickup of trip.pickups) {
    const passengerId = trip.requests.get(pickup.requestId)?.passengerId;
    if (
      pickup.isBoarded ||
      pickup.point === null ||
      pickup.pickupAt === null ||
      !passengerId
    ) {
      continue;
    }
    const km =
      straightLineKm(coordinates, pickup.point.coordinates) * ROAD_FACTOR;
    const estimatedAt = new Date(positionAt + (km / speedKmPerMin) * MINUTE_MS);
    estimates.push({
      requestId: pickup.requestId,
      passengerId,
      pickupAt: pickup.pickupAt,
      estimatedAt,
      delayMin: Math.round(
        (estimatedAt.getTime() - pickup.pickupAt.getTime()) / MINUTE_MS,
      ),
    });
  }
  return estimates;
}

// Quiénes van a esperar al conductor más de thresholdMin
export function detectPickupDelays(
  trip: TripTwin,
  thresholdMin: number,
): PickupDelay[] {
  return estimatePickups(trip)
    .filter(({ delayMin }) => delayMin > thresholdMin)
    .map(({ requestId, passengerId, estimatedAt, delayMin }) => ({
      requestId,
      passengerId,
      estimatedAt,
      delayMin,
    }));
}

// La velocidad media que OSRM supone hasta el destino, acotada a lo creíble
export function driverSpeedKmh({
  remainingKm,
  remainingMin,
}: TripTwin): number {
  if (remainingKm === null || remainingMin === null || remainingMin <= 0) {
    return FALLBACK_SPEED_KMH;
  }
  const speed = (remainingKm / remainingMin) * 60;
  return Math.min(MAX_SPEED_KMH, Math.max(MIN_SPEED_KMH, speed));
}
