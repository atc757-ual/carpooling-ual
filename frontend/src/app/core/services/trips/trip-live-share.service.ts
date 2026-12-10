import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { publicWebOrigin } from '../../../shared/utils/public-url.util';
import { ApiError, rethrowUnlessApiError } from '../../models/api-error.model';
import { SharedTrip, TripShareLink } from '../../models/trip-share.model';
import { PreferencesPlugin } from '../../plugins/preferences-plugin';
import { SHARED_LINK_KEY_PREFIX } from '../auth/user-device-data';
import { TripShareService } from './trip-share.service';

// Compartir el viaje en directo (pasajero): genera el enlace secreto y lee el
// viaje compartido (sin cuenta). El enlace se apaga solo al terminar el viaje
// (sin «Dejar de compartir», decidido el 09/12/2026). El servidor solo guarda
// la huella del enlace, así que el enlace se recuerda en el dispositivo para
// volver a enviarlo; si se pierde (otro móvil, datos borrados), se genera otro
@Injectable({ providedIn: 'root' })
export class TripLiveShareService {
  private readonly http = inject(HttpClient);
  private readonly preferences = inject(PreferencesPlugin);
  private readonly tripShare = inject(TripShareService);
  private readonly apiUrl = environment.apiUrl;

  // Comparte el viaje con el menú del sistema (o WhatsApp): el texto y, si se
  // indica el viaje, su enlace en directo. Si la API no da el enlace, se
  // comparte al menos el texto
  async shareTrip({ tripId, title, text }: LiveShareContent): Promise<void> {
    let url: string | undefined;
    if (tripId) {
      try {
        url = await this.linkFor(tripId);
      } catch (error) {
        rethrowUnlessApiError(error);
      }
    }
    await this.tripShare.share({ title, text, url });
  }

  // El enlace de este viaje: el que ya se envió, si sigue funcionando (crear
  // otro apagaría el que tiene la persona a la que se mandó); si no, uno nuevo
  private async linkFor(tripId: string): Promise<string> {
    const sent = await this.preferences.get(sharedLinkKey(tripId));
    if (sent && (await this.isWorking(sent))) {
      return sent;
    }
    return this.create(tripId);
  }

  // Lo que ve quien abre el enlace
  getShared(token: string): Promise<SharedTrip> {
    return this.request(this.http.get<SharedTrip>(`${this.apiUrl}/shares/${token}`));
  }

  // Genera un enlace nuevo (el anterior deja de funcionar) y lo recuerda.
  // Devuelve la dirección completa para enviarla
  private async create(tripId: string): Promise<string> {
    const link = await this.request(
      this.http.post<TripShareLink>(`${this.apiUrl}/trips/${tripId}/share`, {}),
    );
    // La dirección pública (en la app, la configurada; si no, la de la página)
    const fullUrl = `${publicWebOrigin() ?? globalThis.location.origin}${link.url}`;
    await this.preferences.set(sharedLinkKey(tripId), fullUrl);
    return fullUrl;
  }

  private async isWorking(link: string): Promise<boolean> {
    try {
      await this.getShared(link.slice(link.lastIndexOf('/') + 1));
      return true;
    } catch (error) {
      rethrowUnlessApiError(error);
      return false;
    }
  }

  private async request<T>(source: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(source);
    } catch (error) {
      throw ApiError.fromHttpError(error);
    }
  }
}

function sharedLinkKey(tripId: string): string {
  return `${SHARED_LINK_KEY_PREFIX}${tripId}`;
}

export interface LiveShareContent {
  // Del pasajero con plaza: el viaje cuyo enlace en directo se añade
  tripId: string | null;
  title: string;
  text: string;
}
