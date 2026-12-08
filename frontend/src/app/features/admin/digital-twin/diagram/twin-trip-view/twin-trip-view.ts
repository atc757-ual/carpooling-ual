import { Component, computed, input } from '@angular/core';
import { TripTwinState } from '../../../../../core/models/digital-twin.model';
import {
  RoutePoint,
  TripRouteMap,
} from '../../../../../shared/components/ui/trip-route-map/trip-route-map';
import {
  delayText,
  formatHour,
  pickupOffsetPercent,
  pickupTone,
  PICKUP_SCALE,
} from '../twin-diagram.util';

// Lo que piensa el gemelo de un viaje en curso: dónde está el conductor
// (mapa) y, por cada recogida que falta, la hora prevista frente a la que
// estima con su última posición, con el umbral a partir del que avisa
@Component({
  selector: 'app-twin-trip-view',
  imports: [TripRouteMap],
  templateUrl: './twin-trip-view.html',
  styleUrl: './twin-trip-view.scss',
})
export class TwinTripView {
  readonly trip = input.required<TripTwinState>();

  // Sin origen, el viaje está cerrado: el gemelo ya ha olvidado su recorrido
  readonly map = computed(() => {
    const { route, position, positionAt } = this.trip();
    if (route.origin === null || route.destination === null) {
      return null;
    }
    const pickups: RoutePoint[] = route.pickups.flatMap(({ point }, index) =>
      point ? [{ coordinates: point.coordinates, label: `Recogida ${index + 1}` }] : [],
    );
    const origin = { coordinates: route.origin.coordinates, label: 'Origen' };
    const destination = { coordinates: route.destination.coordinates, label: 'Destino' };
    // El recorrido hecho; si aún no hay, la línea por los puntos previstos
    const geometry = route.track ?? {
      type: 'LineString' as const,
      coordinates: [origin, ...pickups, destination].map((point) => point.coordinates),
    };
    const car: RoutePoint | null = position
      ? {
          coordinates: position.coordinates,
          label: positionAt ? `Conductor a las ${formatHour(positionAt)}` : 'Conductor',
        }
      : null;
    return { route: { geometry }, origin, destination, pickups, car };
  });

  readonly estimates = computed(() => {
    const { route, pickupEstimates, delayThresholdMin } = this.trip();
    return pickupEstimates.map((estimate) => {
      const index = route.pickups.findIndex(({ requestId }) => requestId === estimate.requestId);
      const tone = pickupTone(estimate.delayMin, delayThresholdMin);
      return {
        requestId: estimate.requestId,
        label: `Recogida ${index + 1}`,
        planned: formatHour(estimate.pickupAt),
        estimated: formatHour(estimate.estimatedAt),
        delay: delayText(estimate.delayMin),
        tone,
        verdict: tone === 'danger' ? 'El gemelo avisa al pasajero' : 'Sin aviso',
        offset: pickupOffsetPercent(estimate.delayMin),
      };
    });
  });

  // Dónde caen en la franja la hora prevista y el umbral
  protected readonly plannedOffset = pickupOffsetPercent(0);
  readonly thresholdOffset = computed(() => pickupOffsetPercent(this.trip().delayThresholdMin));
  protected readonly scale = PICKUP_SCALE;

  readonly boarded = computed(
    () => this.trip().route.pickups.filter(({ isBoarded }) => isBoarded).length,
  );
}
