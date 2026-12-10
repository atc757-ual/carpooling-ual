import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { IonButton, ModalController } from '@ionic/angular';
import { translate, TranslocoPipe } from '@jsverse/transloco';
import { cloudOfflineOutline } from 'ionicons/icons';
import { AuthService } from '../../../../core/services/auth/auth.service';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { Illustration } from '../../ui/illustration/illustration';
import { nameDialog } from '../modal-header/modal-header';

// Cómo se cierra la ventana: con la sesión recuperada o porque ya no vale
export const SESSION_RESTORED = 'restored';
export const SESSION_ENDED = 'ended';

// Al abrir la app con la sesión guardada y el servidor sin responder: una
// ventana a pantalla completa en vez de la bienvenida (la sesión sigue
// abierta). Se cierra sola al recuperarla, con «Reintentar» o al volver la
// conexión; si el servidor dice que ya no vale, se sigue sin sesión
@Component({
  selector: 'app-offline-session-modal',
  imports: [IonButton, EmptyState, Illustration, TranslocoPipe],
  templateUrl: './offline-session-modal.html',
  styleUrl: './offline-session-modal.scss',
})
export class OfflineSessionModal {
  private readonly auth = inject(AuthService);
  private readonly modalController = inject(ModalController);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly isRetrying = signal(false);
  // Tras un intento que no ha podido: se anuncia que sigue sin conexión
  readonly hasFailed = signal(false);

  protected readonly offlineIcon = cloudOfflineOutline;

  constructor() {
    const handleOnline = (): void => void this.handleRetry();
    globalThis.addEventListener('online', handleOnline);
    inject(DestroyRef).onDestroy(() => globalThis.removeEventListener('online', handleOnline));
    // La ventana no lleva cabecera: su nombre, el título
    afterNextRender(() => {
      const modal = this.host.nativeElement.closest('ion-modal');
      if (modal) {
        nameDialog(modal, translate('offlineSession.title'));
      }
    });
  }

  async handleRetry(): Promise<void> {
    if (this.isRetrying()) {
      return;
    }
    this.isRetrying.set(true);
    this.hasFailed.set(false);
    try {
      await this.auth.restoreSession();
    } finally {
      this.isRetrying.set(false);
    }
    if (this.auth.isLoggedIn()) {
      await this.modalController.dismiss(null, SESSION_RESTORED);
    } else if (this.auth.isSessionUnreachable()) {
      this.hasFailed.set(true);
    } else {
      await this.modalController.dismiss(null, SESSION_ENDED);
    }
  }
}
