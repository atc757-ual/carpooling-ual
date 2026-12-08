import type { Trip } from './entities/trip.entity';
import type { TripViewerAccessService } from './trip-viewer-access.service';
import type { TripRouteView } from './trips.service';

// Para los tests de otros módulos: los nombres y el trazado del viaje tal
// cual (la regla de qué ve cada uno se prueba en
// trip-viewer-access.service.spec.ts)
export const namesAsIs = {
  namesFor: (trip: Trip) =>
    Promise.resolve({
      originName: trip.originName,
      destinationName: trip.destinationName,
    }),
  routeFor: (view: TripRouteView) => Promise.resolve(view),
} as unknown as TripViewerAccessService;
