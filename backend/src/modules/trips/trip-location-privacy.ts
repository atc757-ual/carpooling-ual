import type { Point } from 'typeorm';
import { approximateCoordinates } from '../../shared/geo/approximate-coordinates';

// La cuadrícula es común (shared/geo): los extremos del viaje para quien no
// tiene plaza y la copia del gemelo para la simulación se redondean igual
export { APPROXIMATE_GRID_DEGREES } from '../../shared/geo/approximate-coordinates';

interface EndpointChanges {
  origin?: unknown;
  destination?: unknown;
  originLocality?: string;
  destinationLocality?: string;
}

// Al cambiar un extremo sin decir su población, la anterior ya no vale: se
// vacía, para no enseñar la zona del sitio de antes
export function staleLocalities(changes: EndpointChanges): {
  originLocality?: null;
  destinationLocality?: null;
} {
  return {
    ...(changes.origin !== undefined &&
      changes.originLocality === undefined && { originLocality: null }),
    ...(changes.destination !== undefined &&
      changes.destinationLocality === undefined && {
        destinationLocality: null,
      }),
  };
}

// El centro de la celda de la cuadrícula en que cae el punto (GeoJSON:
// [longitud, latitud])
export function approximatePoint(point: Point): Point {
  return {
    type: 'Point',
    coordinates: approximateCoordinates(point.coordinates),
  };
}
