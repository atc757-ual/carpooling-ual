import { translate, TranslocoPipe } from '@jsverse/transloco';
import { Component, computed, inject, linkedSignal, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonCard, IonCardContent, IonIcon } from '@ionic/angular';
import { carOutline, personOutline } from 'ionicons/icons';
import { RouteLines } from '../../../shared/components/ui/route-text/route-lines';
import { AuthService } from '../../../core/services/auth/auth.service';
import { TripEntryResponse } from '../../../core/models/my-trips.model';
import { MyTripsChangesService } from '../../../core/services/trips/my-trips-changes.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { formatDateLabel } from '../../../shared/components/ui/datetime-field/datetime-field';
import { formatTime } from '../../matching/trip-results';
import { routeEnds } from '../my-trips/my-trips-summary';
import { isOpenRequest, NextTrip, nextTripLink, nextTripStatus, pickNextTrip } from './next-trip';
import { localizedComputed } from '../../../core/i18n/localized-computed';

// «Tu próximo viaje», lo principal de En curso: el viaje más cercano del
// usuario en cualquiera de sus papeles, con la hora, el estado, el papel, la
// ruta y el botón al viaje. Sin viaje no se ve; con uno en marcha tampoco (En
// curso abre su mapa, isLive). Ionic guarda las pantallas: quien la usa llama
// a reload() al volver a la pestaña (ionViewWillEnter)
@Component({
  selector: 'app-next-trip-card',
  imports: [RouterLink, IonButton, IonCard, IonCardContent, IonIcon, RouteLines, TranslocoPipe],
  templateUrl: './next-trip-card.html',
  styleUrl: './next-trip-card.scss',
})
export class NextTripCard {
  private readonly auth = inject(AuthService);
  private readonly trips = inject(TripsService);
  private readonly myTripsChanges = inject(MyTripsChangesService);

  private readonly profiles = computed(() => {
    this.auth.currentUser();
    return {
      canDrive: this.auth.hasProfile('driver'),
      canRide: this.auth.hasProfile('passenger'),
    };
  });

  // También cuando el usuario cambia sus viajes (publica, cancela, empieza...)
  private readonly data = resource({
    params: () => ({ ...this.profiles(), version: this.myTripsChanges.version() }),
    loader: async ({ params }): Promise<NextTrip | null> => {
      // La primera página de «Próximos» ya va por la salida (la en curso,
      // primero) y con los dos papeles: basta para el más cercano
      const { items } = await this.trips.listMyTripEntries('upcoming', 0);
      const candidates = await Promise.all(items.map((entry) => this.toCandidate(entry, params)));
      return pickNextTrip(candidates.filter((candidate) => candidate !== null));
    },
  });

  // Mientras vuelve a preguntar (al volver a la pestaña o al cambiar sus
  // viajes), el de antes: la tarjeta y el título de Inicio no parpadean
  readonly next = linkedSignal<NextTrip | null | undefined, NextTrip | null>({
    source: () => (this.data.hasValue() ? this.data.value() : undefined),
    computation: (value, previous) => (value === undefined ? (previous?.value ?? null) : value),
  });
  // Ya ha respondido alguna vez (bien o con error): Inicio no enseña «sin
  // viajes» antes de saberlo
  readonly isKnown = linkedSignal<boolean, boolean>({
    source: () => this.data.hasValue() || this.data.error() !== undefined,
    computation: (known, previous) => known || (previous?.value ?? false),
  });
  readonly isLive = computed(() => this.next()?.trip.status === 'in_progress');
  readonly link = computed(() => {
    const next = this.next();
    return next ? nextTripLink(next) : '';
  });
  readonly status = localizedComputed(() => {
    const next = this.next();
    return next ? nextTripStatus(next) : null;
  });
  readonly when = localizedComputed(() => {
    const next = this.next();
    if (!next) {
      return '';
    }
    const day = formatDateLabel(new Date(next.trip.departureAt).toLocaleDateString('sv-SE'));
    return `${day} · ${formatTime(next.trip.departureAt)}`;
  });
  // El botón del pie: al viaje (conductor), a la plaza o a la solicitud
  readonly actionLabel = localizedComputed(() => {
    const next = this.next();
    if (next?.role === 'passenger') {
      return translate(
        next.request.status === 'pending' ? 'nextTrip.viewRequest' : 'nextTrip.viewSeat',
      );
    }
    return translate('nextTrip.viewTrip');
  });
  // El origen y el destino («Hacia» y «Desde»)
  readonly ends = localizedComputed(() => {
    const next = this.next();
    return next ? routeEnds(next.trip) : null;
  });
  reload(): void {
    this.data.reload();
  }

  // Una fila de Tus viajes como candidata, con los papeles que tiene. Del
  // pasajero, solo las plazas pendientes o aceptadas, y se pide su viaje
  private async toCandidate(
    entry: TripEntryResponse,
    { canDrive, canRide }: { canDrive: boolean; canRide: boolean },
  ): Promise<NextTrip | null> {
    if (entry.role === 'driver') {
      return canDrive ? { role: 'driver', trip: entry.trip } : null;
    }
    if (!canRide || !isOpenRequest(entry.request)) {
      return null;
    }
    return {
      role: 'passenger',
      request: entry.request,
      trip: await this.trips.getTrip(entry.request.trip.id),
    };
  }

  protected readonly driverIcon = carOutline;
  protected readonly passengerIcon = personOutline;
}
