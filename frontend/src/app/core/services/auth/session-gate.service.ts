import { inject, Injectable } from '@angular/core';
import { ModalController } from '@ionic/angular';
import {
  OfflineSessionModal,
  SESSION_ENDED,
  SESSION_RESTORED,
} from '../../../shared/components/modals/offline-session-modal/offline-session-modal';

// La puerta de la sesión guardada que no se pudo comprobar al abrir la app
// (AuthService.isSessionUnreachable): los guards esperan aquí en vez de
// mandar a la bienvenida. Abre la ventana «Sin conexión» (una sola, aunque
// la pidan varios guards) y devuelve si la sesión se ha recuperado
@Injectable({ providedIn: 'root' })
export class SessionGateService {
  private readonly modalController = inject(ModalController);
  private pending: Promise<boolean> | null = null;

  waitForSession(): Promise<boolean> {
    this.pending ??= this.openOfflineModal().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  private async openOfflineModal(): Promise<boolean> {
    const modal = await this.modalController.create({
      component: OfflineSessionModal,
      cssClass: 'offline-dialog',
      backdropDismiss: false,
      // Solo se cierra al saber si hay sesión (ni con Escape ni con «atrás»)
      canDismiss: (_data, role) =>
        Promise.resolve(role === SESSION_RESTORED || role === SESSION_ENDED),
    });
    await modal.present();
    const { role } = await modal.onDidDismiss();
    return role === SESSION_RESTORED;
  }
}
