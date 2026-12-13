import { Component, inject } from '@angular/core';
import { IonButton, IonCard } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { WelcomeTourService } from '../../../../core/services/ui/welcome-tour.service';

// «¿Primera vez en la app?» con «Ver el recorrido», que vuelve a abrir el
// recorrido de bienvenida. En la columna de 4 de Ayuda y soporte, sobre la
// tarjeta de soporte (comparte su aspecto)
@Component({
  selector: 'app-help-tour-card',
  imports: [IonButton, IonCard, TranslocoPipe],
  template: `
    <ion-card class="help-support-card">
      <div class="help-support-card__text">
        <h2 class="help-support-card__title text-card-title">{{ 'help.tourTitle' | transloco }}</h2>
        <span class="text-body-s text-color-muted">{{ 'help.tourText' | transloco }}</span>
      </div>
      <ion-button fill="outline" expand="block" (click)="handleOpenTour()">
        {{ 'help.tourButton' | transloco }}
      </ion-button>
    </ion-card>
  `,
  styleUrl: '../help-side-card.scss',
})
export class HelpTourCard {
  private readonly welcomeTour = inject(WelcomeTourService);

  async handleOpenTour(): Promise<void> {
    await this.welcomeTour.show();
  }
}
