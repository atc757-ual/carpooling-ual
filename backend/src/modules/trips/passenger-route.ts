import type { LineString } from 'typeorm';
import { straightLineKm } from '../../shared/geo/straight-line-km';

// El tramo del trazado que le toca a un pasajero: desde el punto más cercano
// a su recogida hasta el más cercano a su bajada (sin uno de ellos, desde el
// principio o hasta el final). Así no ve de dónde sale el conductor ni
// adónde va después de dejarle. Pura: la usa TripViewerAccessService
export function passengerRoute(
  geometry: LineString,
  { from, to }: { from?: number[]; to?: number[] },
): LineString {
  const { coordinates } = geometry;
  const start = from ? nearestIndex(coordinates, from) : 0;
  const end = to ? nearestIndex(coordinates, to) : coordinates.length - 1;
  // La bajada antes que la recogida en el trazado (no debería pasar): la
  // línea recta entre las dos
  if (from && to && end < start) {
    return { type: 'LineString', coordinates: [from, to] };
  }
  return {
    type: 'LineString',
    coordinates: [
      ...(from ? [from] : []),
      ...coordinates.slice(start, end + 1),
      ...(to ? [to] : []),
    ],
  };
}

function nearestIndex(coordinates: number[][], point: number[]): number {
  let nearest = 0;
  let nearestKm = Number.POSITIVE_INFINITY;
  coordinates.forEach((coordinate, index) => {
    const km = straightLineKm(coordinate, point);
    if (km < nearestKm) {
      nearest = index;
      nearestKm = km;
    }
  });
  return nearest;
}
