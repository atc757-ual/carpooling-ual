import { HttpInterceptorFn } from '@angular/common/http';
import { environment } from '../../../environments/environment';

// Con la API detrás del túnel de ngrok (la APK de pruebas), ngrok contesta a
// lo que parece un navegador con su página de aviso (HTML) en vez de pasar la
// petición: la app no puede leerla y nada carga. Esta cabecera se lo salta.
// Solo va a la API y solo si es de ngrok; en local y con un servidor propio
// no cambia nada
export const NGROK_SKIP_WARNING_HEADER = 'ngrok-skip-browser-warning';
const NGROK_HOST = /\.ngrok(-free)?\.(app|dev|io)(:\d+)?$/;

export function isNgrokApi(apiUrl: string): boolean {
  try {
    return NGROK_HOST.test(new URL(apiUrl).host);
  } catch (error) {
    // Una dirección relativa (/api, la web) no es de ngrok
    if (error instanceof TypeError) return false;
    throw error;
  }
}

export const ngrokInterceptor: HttpInterceptorFn = (request, next) => {
  const { apiUrl } = environment;
  if (!request.url.startsWith(apiUrl) || !isNgrokApi(apiUrl)) {
    return next(request);
  }
  return next(request.clone({ setHeaders: { [NGROK_SKIP_WARNING_HEADER]: 'true' } }));
};
