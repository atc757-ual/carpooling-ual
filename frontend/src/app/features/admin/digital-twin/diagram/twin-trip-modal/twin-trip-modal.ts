import {
  Component,
  computed,
  DestroyRef,
  inject,
  Input,
  OnInit,
  resource,
  signal,
} from '@angular/core';
import { IonSkeletonText, ModalController } from '@ionic/angular';
import { ApiError } from '../../../../../core/models/api-error.model';
import { AdminOverviewService } from '../../../../../core/services/admin/admin-overview.service';
import { ModalHeader } from '../../../../../shared/components/modals/modal-header/modal-header';
import { getErrorMessage } from '../../../../../shared/utils/error-message.util';
import { TwinTripView } from '../twin-trip-view/twin-trip-view';

// Cada cuánto se vuelve a pedir lo que el gemelo estima del viaje (como el
// resto del esquema)
export const TRIP_REFRESH_MS = 2000;

// Lo que el gemelo piensa de un viaje en curso (mapa y recogidas estimadas), en
// una ventana encima del esquema: se abre desde «Viajes en curso» y, al
// cerrarla, el esquema sigue igual
@Component({
  selector: 'app-twin-trip-modal',
  imports: [IonSkeletonText, ModalHeader, TwinTripView],
  template: `
    <app-modal-header [title]="title" (closed)="handleClose()" />
    <!-- Sin ion-content: así la ventana toma el alto de su contenido -->
    <div class="modal-body">
      @if (tripTwin.hasValue()) {
        <app-twin-trip-view [trip]="tripTwin.value()" />
      } @else if (error(); as error) {
        <p class="notice notice--danger text-body-s">{{ error }}</p>
      } @else {
        <ion-skeleton-text class="twin-trip-modal__skeleton" animated />
      }
    </div>
  `,
  styles: `
    .twin-trip-modal__skeleton {
      height: 16rem; // 256px
    }
  `,
})
export class TwinTripModal implements OnInit {
  private readonly overviewService = inject(AdminOverviewService);
  private readonly modalController = inject(ModalController);
  private readonly destroyRef = inject(DestroyRef);

  // componentProps de ModalController
  @Input({ required: true }) tripId!: string;
  @Input({ required: true }) title!: string;

  private readonly id = signal<string | undefined>(undefined);
  readonly tripTwin = resource({
    params: () => this.id(),
    loader: ({ params }) => this.overviewService.tripTwin(params),
  });
  readonly error = computed(() => {
    const error = this.tripTwin.error();
    return error ? getErrorMessage(ApiError.fromHttpError(error)) : null;
  });

  ngOnInit(): void {
    this.id.set(this.tripId);
    const timer = setInterval(() => this.tripTwin.reload(), TRIP_REFRESH_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  handleClose(): Promise<boolean> {
    return this.modalController.dismiss();
  }
}

export async function openTwinTripModal(
  modalController: ModalController,
  trip: { id: string; title: string },
): Promise<void> {
  const modal = await modalController.create({
    component: TwinTripModal,
    cssClass: 'info-dialog',
    componentProps: { tripId: trip.id, title: trip.title },
  });
  await modal.present();
}
