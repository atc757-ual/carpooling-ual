import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth/auth.service';
import { SessionGateService } from '../services/auth/session-gate.service';
import {
  HOME_PATH,
  LIVE_PATH,
  LOGIN_PATH,
  PUBLISH_PATH,
  RETURN_URL_PARAM,
  SEARCH_PATH,
  WELCOME_PATH,
} from './redirect-paths';

// Las entradas a la app: /tabs (la redirección a Inicio se aplica antes del
// guard, que ya la recibe) y las pestañas principales
const ENTRY_PATHS: ReadonlySet<string> = new Set([HOME_PATH, LIVE_PATH, PUBLISH_PATH, SEARCH_PATH]);

// Rutas que exigen sesión: sin ella, al login, recordando la página pedida. Al
// abrir la app sin sesión, a la bienvenida. Con la sesión guardada y el
// servidor sin responder, se espera a recuperarla (la ventana «Sin conexión»)
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  if (auth.isLoggedIn()) {
    return true;
  }
  const router = inject(Router);
  const redirect = (): UrlTree =>
    ENTRY_PATHS.has(state.url)
      ? router.createUrlTree([WELCOME_PATH])
      : router.createUrlTree([LOGIN_PATH], { queryParams: { [RETURN_URL_PARAM]: state.url } });
  if (auth.isSessionUnreachable()) {
    return inject(SessionGateService)
      .waitForSession()
      .then((isRestored) => isRestored || redirect());
  }
  return redirect();
};
