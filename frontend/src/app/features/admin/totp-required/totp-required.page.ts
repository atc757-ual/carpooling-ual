import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent, NavController } from '@ionic/angular';
import { ADMIN_PATH, HOME_PATH, WELCOME_PATH } from '../../../core/guards/redirect-paths';
import { ApiError } from '../../../core/models/api-error.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { confirmLogout } from '../../../core/services/auth/confirm-logout';
import { ConfirmService } from '../../../core/services/ui/confirm.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { AuthLayout } from '../../../shared/components/layout/auth-layout/auth-layout';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { TotpSetup } from '../security/totp-setup/totp-setup';

// Antes de entrar en el panel, el administrador activa el doble factor
// (obligatorio). Solo puede activarlo, cerrar sesión o, si también conduce o
// viaja, seguir en la app. En español, como el panel
@Component({
  selector: 'app-totp-required-page',
  imports: [IonButton, IonContent, AuthLayout, TotpSetup],
  templateUrl: './totp-required.page.html',
  styleUrls: ['../../auth/auth-form.scss', './totp-required.page.scss'],
})
export class TotpRequiredPage {
  private readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  private readonly navController = inject(NavController);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  // Adónde iba (withComponentInputBinding)
  readonly returnUrl = input<string>();
  readonly canUseApp = computed(
    () => this.auth.hasProfile('driver') || this.auth.hasProfile('passenger'),
  );

  // La sesión se renueva: el token nuevo ya lleva el perfil de administrador
  async handleFinished(): Promise<void> {
    try {
      await this.auth.refreshAccessToken();
      await this.router.navigateByUrl(this.returnUrl() || ADMIN_PATH, { replaceUrl: true });
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
    }
  }

  async handleGoToApp(): Promise<void> {
    await this.navController.navigateRoot(HOME_PATH);
  }

  async handleLogout(): Promise<void> {
    if (!(await confirmLogout(this.confirm))) {
      return;
    }
    await this.auth.logout();
    await this.navController.navigateRoot(WELCOME_PATH);
  }
}
