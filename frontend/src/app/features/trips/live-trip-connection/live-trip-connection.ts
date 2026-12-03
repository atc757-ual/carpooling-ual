import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { alertCircleOutline, cloudOfflineOutline } from 'ionicons/icons';
import { EmptyState } from '../../../shared/components/ui/empty-state/empty-state';
import { isGone } from '../live-trip-connection.util';

// Lo que dice «En curso» (pasajero y conductor) cuando falla una carga:
// - con el viaje ya en pantalla, un aviso encima («No hay conexión con el
//   servidor…») con «Reintentar», y el viaje se queda como estaba;
// - sin él: si ya no existe, «No encontramos este viaje»; si es la conexión,
//   «No hemos podido cargar el viaje» con «Reintentar».
// El aviso va en un output que está siempre en la página, para que el lector
// lo anuncie al aparecer (WCAG 4.1.3); antes, cualquier error decía que el
// viaje no existía (WCAG 3.3.1)
@Component({
  selector: 'app-live-trip-connection',
  imports: [RouterLink, IonButton, IonIcon, TranslocoPipe, EmptyState],
  styleUrl: './live-trip-connection.scss',
  template: `
    @if (hasTrip()) {
      <output class="live-connection">
        @if (error()) {
          <div class="notice notice--warning notice--icon live-connection__notice">
            <ion-icon [icon]="offlineIcon" aria-hidden="true" />
            <span>{{ 'live.offline' | transloco }}</span>
            <ion-button fill="outline" size="small" (click)="retry.emit()">
              {{ 'common.retry' | transloco }}
            </ion-button>
          </div>
        }
      </output>
    } @else if (isGone()) {
      <app-empty-state
        class="live-connection__state"
        role="alert"
        [isCard]="true"
        [icon]="alertIcon"
        [heading]="'live.encontramosEsteViaje' | transloco"
        [hint]="'live.puedeQueEsteDisponible' | transloco"
      >
        <ion-button routerLink="/tabs/trips">{{ 'live.volverTusViajes' | transloco }}</ion-button>
      </app-empty-state>
    } @else {
      <app-empty-state
        class="live-connection__state"
        role="alert"
        [isCard]="true"
        [icon]="offlineIcon"
        [heading]="'live.couldNotLoad' | transloco"
        [hint]="'live.checkConnection' | transloco"
      >
        <ion-button (click)="retry.emit()">{{ 'common.retry' | transloco }}</ion-button>
      </app-empty-state>
    }
  `,
})
export class LiveTripConnection {
  // El error de la última carga (o undefined si fue bien)
  readonly error = input<unknown>();
  // Si el viaje ya está en pantalla (el último dato bueno)
  readonly hasTrip = input.required<boolean>();
  readonly retry = output<void>();

  protected readonly isGone = computed(() => isGone(this.error()));
  protected readonly alertIcon = alertCircleOutline;
  protected readonly offlineIcon = cloudOfflineOutline;
}
