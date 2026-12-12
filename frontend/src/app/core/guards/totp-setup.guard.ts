import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth/auth.service';
import { ADMIN_PATH, RETURN_URL_PARAM, TOTP_REQUIRED_PATH } from './redirect-paths';

// El panel: el administrador sin el doble factor obligatorio lo activa antes
// (recordando adónde iba). La API lo vuelve a comprobar: hasta entonces su
// token no lleva el perfil de administrador
export const totpSetupGuard: CanActivateFn = (_route, state) =>
  !inject(AuthService).isTotpSetupRequired() ||
  inject(Router).createUrlTree([TOTP_REQUIRED_PATH], {
    queryParams: { [RETURN_URL_PARAM]: state.url },
  });

// La pantalla para activarlo: solo si hace falta
export const totpSetupOnlyGuard: CanActivateFn = () =>
  inject(AuthService).isTotpSetupRequired() || inject(Router).createUrlTree([ADMIN_PATH]);
