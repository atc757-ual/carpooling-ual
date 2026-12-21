import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiError } from '../../models/api-error.model';
import {
  TotpEnrollment,
  TotpLoginCode,
  TotpRecoveryCodes,
  TotpStatus,
} from '../../models/totp.model';
import { AuthService } from './auth.service';

// El doble factor de mi cuenta de administrador: ver si está activado,
// activarlo (contraseña → código del correo → código de la app) y desactivarlo. El segundo paso
// del login está en AuthService. Lanza ApiError
@Injectable({ providedIn: 'root' })
export class TotpService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/users/me/totp`;

  getStatus(): Promise<TotpStatus> {
    return this.call(this.http.get<TotpStatus>(this.url));
  }

  // Envía al correo de la cuenta el código para activarlo. Sin contraseña si
  // acaba de entrar; si no, PASSWORD_CONFIRMATION_REQUIRED
  requestEmailCode(password?: string): Promise<void> {
    return this.call(this.http.post<void>(`${this.url}/email-code`, { password }));
  }

  // Con el código del correo, prepara un secreto nuevo. No se activa hasta
  // confirmarlo con un código de la app
  start(emailCode: string): Promise<TotpEnrollment> {
    return this.call(this.http.post<TotpEnrollment>(this.url, { emailCode }));
  }

  // Cierra las demás sesiones: el token de renovación dice cuál es esta. Se
  // renueva antes para que no cambie a mitad, si el de acceso caducara. Los
  // códigos de recuperación solo se devuelven aquí, una vez
  async confirm(code: string): Promise<string[]> {
    const refreshToken = await this.auth.renewRefreshToken();
    const { recoveryCodes } = await this.call(
      this.http.post<TotpRecoveryCodes>(`${this.url}/confirm`, { code, refreshToken }),
    );
    return recoveryCodes;
  }

  // Con el código de la app o, sin el móvil, con uno de recuperación
  disable(code: TotpLoginCode): Promise<void> {
    return this.call(this.http.post<void>(`${this.url}/disable`, code));
  }

  private async call<T>(request: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (error) {
      throw ApiError.fromHttpError(error);
    }
  }
}
