import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth/auth.service';
import { SessionGateService } from '../services/auth/session-gate.service';
import { HOME_PATH } from './redirect-paths';

// Pantallas solo para quien no ha iniciado sesión (bienvenida, login,
// registro): con sesión, al inicio. Con la sesión guardada y el servidor sin
// responder, primero se espera a saber si sigue abierta
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const decide = (): boolean | UrlTree => !auth.isLoggedIn() || router.createUrlTree([HOME_PATH]);
  if (auth.isSessionUnreachable()) {
    return inject(SessionGateService).waitForSession().then(decide);
  }
  return decide();
};
