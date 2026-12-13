import { inject, Injectable } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { WelcomeTourModal } from '../../../shared/components/modals/welcome-tour-modal/welcome-tour-modal';
import { PreferencesPlugin } from '../../plugins/preferences-plugin';
import { AuthService } from '../auth/auth.service';

const TOUR_SHOWN_KEY = 'tour.shown';

// El recorrido de bienvenida: una vez por dispositivo, al entrar por primera
// vez a la app (antes del aviso de permisos), y cuando se quiera desde Ayuda.
// No a las cuentas solo de administrador: no usan la app
@Injectable({ providedIn: 'root' })
export class WelcomeTourService {
  private readonly preferences = inject(PreferencesPlugin);
  private readonly modalController = inject(ModalController);
  private readonly auth = inject(AuthService);

  // Espera a que se cierre, para que lo siguiente (los permisos) no se abra
  // encima
  async offerOnEntry(): Promise<void> {
    if (!this.isAppUser() || (await this.preferences.get(TOUR_SHOWN_KEY))) {
      return;
    }
    await this.preferences.set(TOUR_SHOWN_KEY, 'true');
    await this.show();
  }

  async show(): Promise<void> {
    const modal = await this.modalController.create({
      // Como las demás ventanas de información: la hoja de abajo en el móvil y
      // centrada en escritorio, con el alto de su contenido
      component: WelcomeTourModal,
      cssClass: 'info-dialog',
      // Se sale con «Omitir» o «Entendido», no por un toque fuera sin querer
      backdropDismiss: false,
    });
    await modal.present();
    await modal.onDidDismiss();
  }

  private isAppUser(): boolean {
    return this.auth.hasProfile('driver') || this.auth.hasProfile('passenger');
  }
}
