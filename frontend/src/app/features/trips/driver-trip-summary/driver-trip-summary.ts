import { translate, TranslocoPipe } from '@jsverse/transloco';
import { Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon, IonItem, IonLabel, IonRouterLink } from '@ionic/angular';
import { carOutline } from 'ionicons/icons';
import { DriverTrip } from '../../../core/models/driver.model';
import { DriverTrackingService } from '../../../core/services/drivers/driver-tracking.service';
import { formatDateLabel } from '../../../shared/components/ui/datetime-field/datetime-field';
import { tripStatusLabel } from '../../../shared/utils/trip-status.util';
import { formatTime } from '../../matching/trip-results';
import { tripWayOf } from '../trip-way';
import { localizedComputed } from '../../../core/i18n/localized-computed';

// Cuánto antes de la salida se puede iniciar (START_WINDOW_MIN del backend)
const START_WINDOW_MS = 10 * 60 * 1000;

// Un viaje del conductor en la lista de Mis viajes: cuándo, de dónde a dónde,
// su estado y las plazas. Toda la tarjeta lleva a su detalle (solicitudes,
// chat y cancelar) o, si está en curso, a la pantalla del viaje; abajo, la
// acción principal
import { routeEnds } from '../my-trips/my-trips-summary';
import { RouteText, routeLine } from '../../../shared/components/ui/route-text/route-text';

@Component({
  selector: 'app-driver-trip-summary',
  imports: [RouterLink, IonRouterLink, IonItem, IonLabel, IonIcon, TranslocoPipe, RouteText],
  templateUrl: './driver-trip-summary.html',
  styleUrl: './driver-trip-summary.scss',
})
export class DriverTripSummary {
  private readonly tracking = inject(DriverTrackingService);

  readonly trip = input.required<DriverTrip>();
  readonly pendingCount = input(0);

  // «2 solicitudes por responder»
  readonly pendingLabel = localizedComputed(() => {
    const count = this.pendingCount();
    if (count === 0) {
      return null;
    }
    return count === 1
      ? translate('screens.driverTripSummary.oneRequest')
      : translate('screens.driverTripSummary.solicitudesResponder', { count });
  });

  readonly isInProgress = computed(() => this.trip().status === 'in_progress');
  // Al detalle del viaje, también en curso: a «En curso» lleva el aviso de
  // arriba de «Tus viajes» (y el detalle tiene su botón)
  readonly link = computed(() => `/tabs/trips/published/${this.trip().id}`);
  readonly when = localizedComputed(() => {
    const { departureAt } = this.trip();
    const day = new Date(departureAt).toLocaleDateString('sv-SE');
    return `${formatDateLabel(day)} · ${formatTime(departureAt)}`;
  });
  // En la tarjeta, solo la hora: el día va en el título de su grupo
  readonly time = computed(() => formatTime(this.trip().departureAt));
  readonly isAutoFinished = computed(
    () => this.trip().status === 'finished' && this.trip().finishedBy === 'system',
  );
  readonly route = localizedComputed(() => routeEnds(this.trip()));
  readonly statusLabel = localizedComputed(() => {
    if (this.isAutoFinished()) {
      return translate('myTrips.finalizadoAutomatico');
    }
    return tripStatusLabel(this.trip().status);
  });
  readonly seatsLabel = localizedComputed(() => {
    // El código delante: «VJ-0042 · 2 libres de 3»
    const { availableSeats, offeredSeats, code } = this.trip();
    const seats = translate('screens.driverTripSummary.freeOf', {
      available: availableSeats,
      offered: offeredSeats,
    });
    return `${code} · ${seats}`;
  });
  // Lo que lee el lector de pantalla del enlace (toda la tarjeta)
  readonly linkLabel = localizedComputed(() =>
    translate('screens.driverTripSummary.linkLabel', {
      action: this.action(),
      when: this.when(),
      route: routeLine(this.route().origin, this.route().destination),
    }),
  );
  readonly action = localizedComputed(() => {
    const { status, departureAt } = this.trip();
    if (status === 'confirmed' && Date.now() >= Date.parse(departureAt) - START_WINDOW_MS) {
      return translate('screens.driverTripSummary.iniciarViaje');
    }
    return status === 'published' || status === 'confirmed'
      ? translate('screens.driverTripSummary.verSolicitudes')
      : translate('screens.driverTripSummary.verViaje');
  });

  constructor() {
    // Al volver a la app con un viaje en curso, su posición se sigue enviando
    effect(() => {
      if (this.isInProgress()) {
        this.tracking.start(this.trip().id);
      }
    });
  }

  protected readonly roleIcon = carOutline;
  // «Ida al campus» o «Vuelta a casa», encima del trayecto
  readonly way = computed(() => tripWayOf(this.trip()));
}
