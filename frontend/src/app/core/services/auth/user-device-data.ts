import { PreferencesPlugin } from '../../plugins/preferences-plugin';

// Los datos de una persona que la app guarda en este dispositivo. Se borran
// todos al acabar su sesión (al cerrarla o al caducar), aunque no se haya
// abierto la pantalla que los guarda: en un dispositivo compartido no deben
// quedar sus direcciones ni sus enlaces. Lo que es del dispositivo (tema,
// idioma, permisos, la entrada con huella) no está aquí y se conserva

// Capacitor Preferences
export const PUBLISH_DRAFT_KEY = 'trips.publish-draft';
export const USUAL_TRIP_KEY = 'matching.usual-trip';
export const DEFAULT_VEHICLE_KEY = 'publish.default-vehicle';
// Un enlace de «Compartir viaje» por viaje: trip-live-share:<id del viaje>
export const SHARED_LINK_KEY_PREFIX = 'trip-live-share:';

// sessionStorage: la última búsqueda de esta pestaña
export const TRIP_SEARCH_KEY = 'matching.trip-search';

const USER_PREFERENCE_KEYS = new Set([PUBLISH_DRAFT_KEY, USUAL_TRIP_KEY, DEFAULT_VEHICLE_KEY]);

export function isUserDeviceDataKey(key: string): boolean {
  return USER_PREFERENCE_KEYS.has(key) || key.startsWith(SHARED_LINK_KEY_PREFIX);
}

export async function clearUserDeviceData(preferences: PreferencesPlugin): Promise<void> {
  const keys = await preferences.keys();
  await Promise.all(keys.filter(isUserDeviceDataKey).map((key) => preferences.remove(key)));
  try {
    sessionStorage.removeItem(TRIP_SEARCH_KEY);
  } catch (error) {
    // sessionStorage bloqueado (modo privado estricto): no hay nada guardado
    if (!(error instanceof DOMException)) {
      throw error;
    }
  }
}
