import { Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { IonButton, ModalController } from '@ionic/angular';
import { ModalHeader } from '../../../shared/components/modals/modal-header/modal-header';
import { Illustration } from '../../../shared/components/ui/illustration/illustration';

// Al pulsar el coche sin ningún viaje a la vista: para qué sirve «En curso» y
// cómo conseguir un viaje. Cierra con el rol 'search' o 'publish'; con la ✕ o
// fuera, sin hacer nada
@Component({
  selector: 'app-live-trip-intro-modal',
  imports: [Illustration, IonButton, ModalHeader, TranslocoPipe],
  templateUrl: './live-trip-intro-modal.html',
  styleUrl: './live-trip-intro-modal.scss',
})
export class LiveTripIntroModal {
  private readonly modalController = inject(ModalController);

  handleClose(role: 'search' | 'publish' | 'cancel'): Promise<boolean> {
    return this.modalController.dismiss(null, role);
  }
}
