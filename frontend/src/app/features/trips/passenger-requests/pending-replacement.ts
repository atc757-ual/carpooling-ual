import { computed, effect, inject, resource, Signal } from '@angular/core';
import { Trip } from '../../../core/models/driver.model';
import { SeatRequest } from '../../../core/models/seat-request.model';
import { SeatRequestsService } from '../../../core/services/requests/seat-requests.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { DELAY_REFRESH_MS } from './delay-refresh';

export interface PendingReplacement {
  // Ha pedido plaza en otro viaje para sustituir esta y aún no le contestan
  readonly isWaiting: Signal<boolean>;
  // Ese otro viaje (para decir con quién y a qué hora), si ya ha llegado
  readonly trip: Signal<Trip | undefined>;
  reload(): void;
}

// Su petición pendiente en sustitución de esta plaza, si la hay
export function findPendingReplacement(
  requests: SeatRequest[],
  replacedId: string,
): SeatRequest | null {
  return (
    requests.find(
      ({ replacesRequestId, status }) => replacesRequestId === replacedId && status === 'pending',
    ) ?? null
  );
}

// Si espera respuesta de otro viaje en sustitución de su plaza con retraso.
// Se vuelve a preguntar cada poco: el otro conductor puede contestar con la
// pantalla abierta (si acepta, la página lo ve en la plaza vieja, cancelada).
// Solo mientras isActive (p. ej., con el aviso de retraso): sin él no se
// pregunta. Se llama en el contexto de inyección del componente
export function injectPendingReplacement(
  request: Signal<SeatRequest>,
  isActive: () => boolean = () => true,
): PendingReplacement {
  const requests = inject(SeatRequestsService);
  const trips = inject(TripsService);
  const pending = resource({
    params: () => (isActive() ? request().id : undefined),
    loader: async ({ params }) => findPendingReplacement(await requests.listMine(), params),
  });
  const pendingTripId = computed(() => (pending.hasValue() ? pending.value()?.trip.id : undefined));
  const pendingTrip = resource({
    params: () => pendingTripId(),
    loader: ({ params }) => trips.getTrip(params),
  });
  effect((onCleanup) => {
    if (!isActive()) {
      return;
    }
    const timer = setInterval(() => pending.reload(), DELAY_REFRESH_MS);
    onCleanup(() => clearInterval(timer));
  });
  return {
    isWaiting: computed(() => pendingTripId() !== undefined),
    trip: computed(() => (pendingTrip.hasValue() ? pendingTrip.value() : undefined)),
    reload: () => pending.reload(),
  };
}
