import { Component, inject } from '@angular/core';
import { IonButton, IonCard, ModalController } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { ProfileSupportModal } from '../../profile-support-modal/profile-support-modal';

// «¿No hemos podido resolver tus dudas?» con «Escribir a soporte», que abre
// el formulario en una ventana. En la columna de 4 de Ayuda y soporte y de
// cada pregunta
@Component({
  selector: 'app-help-support-card',
  imports: [IonButton, IonCard, TranslocoPipe],
  template: `
    <ion-card class="help-support-card">
      <div class="help-support-card__text">
        <h2 class="help-support-card__title text-card-title">{{ 'help.moreTitle' | transloco }}</h2>
        <span class="text-body-s text-color-muted">{{ 'help.moreText' | transloco }}</span>
      </div>
      <ion-button fill="outline" expand="block" (click)="handleOpenSupport()">
        {{ 'help.contactSupport' | transloco }}
      </ion-button>
    </ion-card>
  `,
  styleUrl: '../help-side-card.scss',
})
export class HelpSupportCard {
  private readonly modalController = inject(ModalController);

  async handleOpenSupport(): Promise<void> {
    const modal = await this.modalController.create({
      component: ProfileSupportModal,
      cssClass: 'info-dialog',
    });
    await modal.present();
  }
}
