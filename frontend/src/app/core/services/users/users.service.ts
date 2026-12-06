import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiError } from '../../models/api-error.model';
import { RegisterProfile } from '../../models/auth.model';
import { DataExport } from '../../models/data-export.model';
import { UserImpact } from '../../models/my-trips.model';
import {
  ConsentAction,
  LocationConsentSource,
  UserConsents,
} from '../../models/user-consent.model';
import { UpdateMeRequest, User } from '../../models/user.model';

// Datos del propio usuario contra /api/users/me. Los métodos lanzan ApiError
// (ver shared/utils/error-message.util.ts)
@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly http = inject(HttpClient);
  private readonly meUrl = `${environment.apiUrl}/users/me`;

  getMe(): Promise<User> {
    return this.send(this.http.get<User>(this.meUrl));
  }

  updateMe(request: UpdateMeRequest): Promise<User> {
    return this.send(this.http.patch<User>(this.meUrl, request));
  }

  // Lo ahorrado compartiendo coche con los dos papeles (la columna de Tus viajes)
  getImpact(): Promise<UserImpact> {
    return this.send(this.http.get<UserImpact>(`${this.meUrl}/impact`));
  }

  requestPhoneVerification(): Promise<void> {
    return this.send(this.http.post<void>(`${this.meUrl}/phone-verification`, null));
  }

  confirmPhoneVerification(code: string): Promise<User> {
    return this.send(this.http.post<User>(`${this.meUrl}/phone-verification/confirm`, { code }));
  }

  getMyConsents(): Promise<UserConsents> {
    return this.send(this.http.get<UserConsents>(`${this.meUrl}/consents`));
  }

  // Al concederlo, version: la del texto de la ubicación que se leyó
  setLocationConsent(
    action: ConsentAction,
    source: LocationConsentSource = 'settings',
    version?: string,
  ): Promise<UserConsents> {
    return this.send(
      this.http.put<UserConsents>(`${this.meUrl}/consents/location`, {
        action,
        source,
        ...(version ? { version } : {}),
      }),
    );
  }

  // Activa el perfil de conductor o de pasajero (elegir modo). Los perfiles van
  // en el token: hasta renovarlo (AuthService.refreshAccessToken) no se ven
  activateProfile(profile: RegisterProfile): Promise<User> {
    return this.send(this.http.put<User>(`${this.meUrl}/profiles/${profile}`, null));
  }

  // Guarda en el servidor el modo con el que viaja (uno de sus perfiles)
  setActiveMode(mode: RegisterProfile): Promise<User> {
    return this.send(this.http.put<User>(`${this.meUrl}/active-mode`, { mode }));
  }

  // Darse de baja en dos pasos: envía un código de 6 cifras al correo y, con
  // él, desactiva la cuenta (la API cierra todas sus sesiones)
  requestAccountDeletion(): Promise<void> {
    return this.send(this.http.post<void>(`${this.meUrl}/account-deletion`, null));
  }

  verifyAccountDeletionCode(code: string): Promise<void> {
    return this.send(this.http.post<void>(`${this.meUrl}/account-deletion/verify`, { code }));
  }

  confirmAccountDeletion(code: string): Promise<void> {
    return this.send(this.http.post<void>(`${this.meUrl}/account-deletion/confirm`, { code }));
  }

  // Descargar mis datos en dos pasos: envía un código de 6 cifras al correo y,
  // con él (un solo uso), devuelve todos sus datos en un JSON
  requestDataExport(): Promise<void> {
    return this.send(this.http.post<void>(`${this.meUrl}/data-export`, null));
  }

  confirmDataExport(code: string): Promise<DataExport> {
    return this.send(this.http.post<DataExport>(`${this.meUrl}/data-export/confirm`, { code }));
  }

  private async send<T>(request: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (error) {
      throw ApiError.fromHttpError(error);
    }
  }
}
