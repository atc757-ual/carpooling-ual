import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiError, fallbackOnApiError } from '../../models/api-error.model';
import {
  AccessToken,
  LoginRequest,
  RegisterRequest,
  VerifyEmailRequest,
} from '../../models/auth.model';
import { TotpChallenge, TotpLoginCode } from '../../models/totp.model';
import { Profile, User } from '../../models/user.model';
import { PreferencesPlugin } from '../../plugins/preferences-plugin';
import { appLanguage } from '../../i18n/app-locale';
import { bestEffort } from '../../../shared/utils/best-effort.util';
import { clearUserDeviceData } from './user-device-data';

const REFRESH_TOKEN_KEY = 'auth.refresh-token';
const REFRESH_LOCK_NAME = 'carpooling-ual.auth-refresh';
const SESSION_ENDED_CODE = 'INVALID_REFRESH_TOKEN';
// Correo pendiente de verificar, entre el registro (o el login) y la pantalla
// del código. En sessionStorage y no en la URL: es un dato personal y la URL
// queda en el historial y en los registros. Dura lo que la pestaña
const PENDING_EMAIL_KEY = 'auth.pending-verification-email';
// Si ese código viene del registro (cuenta nueva) o de un login de una cuenta
// sin verificar: la pantalla del final cambia el mensaje
const NEW_ACCOUNT_KEY = 'auth.pending-verification-is-new-account';

// Sesión del usuario contra /api/auth.
// - El token de acceso (15 min) solo vive en memoria; el de renovación se
//   guarda (Preferences) para recuperar la sesión al volver a abrir la app.
// - El token de renovación es de un solo uso y el backend cierra la sesión si
//   se reutiliza uno ya usado. Por eso hay una sola renovación a la vez: las
//   peticiones simultáneas comparten la misma y, en la web, las pestañas se
//   turnan con la Web Locks API y cada una lee el último token guardado.
// Los métodos lanzan ApiError (ver shared/utils/error-message.util.ts).
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly preferences = inject(PreferencesPlugin);
  private readonly authUrl = `${environment.apiUrl}/auth`;

  private readonly user = signal<User | null>(null);
  // Hay una sesión guardada que no se ha podido comprobar (el servidor no
  // responde): no es lo mismo que no tener sesión
  private readonly unreachable = signal(false);
  private readonly beforeLogoutTasks: (() => Promise<void>)[] = [];
  private accessToken: string | null = null;
  // Contraseña correcta, falta el código del doble factor. Solo en memoria: al
  // recargar se empieza otra vez por la contraseña
  private readonly totpChallenge = signal<string | null>(null);
  private readonly totpSetupRequired = signal(false);
  private pendingRefresh: Promise<string> | null = null;

  readonly currentUser = this.user.asReadonly();
  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly isSessionUnreachable = this.unreachable.asReadonly();
  readonly isTotpPending = computed(() => this.totpChallenge() !== null);
  // Tiene que activar el doble factor antes de entrar en el panel
  readonly isTotpSetupRequired = this.totpSetupRequired.asReadonly();

  hasProfile(profile: Profile): boolean {
    return this.user()?.profiles.includes(profile) ?? false;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  // Actualiza el usuario actual tras editar el perfil o verificar el teléfono
  updateUser(user: User): void {
    this.user.set(user);
  }

  // Guarda el registro pendiente y envía el código; la cuenta se crea al
  // verificar el correo (verifyEmail), que es cuando se inicia la sesión
  async register(request: RegisterRequest): Promise<void> {
    // Con el idioma de la app: el correo con el código ya llega en él
    const language = appLanguage();
    await this.send(this.http.post<void>(`${this.authUrl}/register`, { language, ...request }));
    this.setPendingVerificationEmail(request.email, true);
  }

  // Verifica el correo con el código enviado; si es correcto, abre la sesión.
  // El correo se borra y el motivo (cuenta nueva o cuenta ya existente) se
  // queda para la pantalla del final del registro
  async verifyEmail(request: VerifyEmailRequest): Promise<User> {
    const token = await this.send(
      this.http.post<AccessToken>(`${this.authUrl}/verify-email`, request),
    );
    await this.startSession(token);
    sessionStorage.removeItem(PENDING_EMAIL_KEY);
    return token.user;
  }

  getPendingVerificationEmail(): string | null {
    return sessionStorage.getItem(PENDING_EMAIL_KEY);
  }

  setPendingVerificationEmail(email: string, isNewAccount: boolean): void {
    sessionStorage.setItem(PENDING_EMAIL_KEY, email);
    sessionStorage.setItem(NEW_ACCOUNT_KEY, String(isNewAccount));
  }

  // Lo lee la pantalla del final del registro. Se borra al cerrar la sesión
  isNewAccount(): boolean {
    return sessionStorage.getItem(NEW_ACCOUNT_KEY) === 'true';
  }

  // Pide un código nuevo (anula el anterior). La API responde lo mismo exista o
  // no el correo y como mucho envía uno por minuto
  resendVerificationCode(email: string): Promise<void> {
    return this.send(this.http.post<void>(`${this.authUrl}/verify-email/resend`, { email }));
  }

  // null si la cuenta tiene doble factor: aún no hay sesión, falta el código
  // (isTotpPending y completeTotpLogin)
  async login(request: LoginRequest): Promise<User | null> {
    const response = await this.send(
      this.http.post<AccessToken | TotpChallenge>(`${this.authUrl}/login`, request),
    );
    if (response['@type'] === 'TotpChallenge') {
      this.totpChallenge.set(response.challengeToken);
      return null;
    }
    await this.startSession(response);
    return response.user;
  }

  // Segundo paso del login: el código de la app o uno de recuperación
  async completeTotpLogin(code: TotpLoginCode): Promise<User> {
    const token = await this.send(
      this.http.post<AccessToken>(`${this.authUrl}/login/totp`, {
        challengeToken: this.totpChallenge(),
        ...code,
      }),
    );
    await this.startSession(token);
    this.totpChallenge.set(null);
    return token.user;
  }

  cancelTotpLogin(): void {
    this.totpChallenge.set(null);
  }

  // Lo que hay que hacer con la sesión aún abierta, justo antes de cerrarla
  // (p. ej. dejar de recibir push en este dispositivo). Un fallo no impide
  // cerrar la sesión
  onBeforeLogout(task: () => Promise<void>): void {
    this.beforeLogoutTasks.push(task);
  }

  // Cierra la sesión en este dispositivo y anula el token en el servidor. Si
  // el servidor no responde (sin conexión), la sesión local ya está cerrada.
  async logout(): Promise<void> {
    await Promise.all(this.beforeLogoutTasks.map((task) => bestEffort(task(), undefined)));
    const refreshToken = await this.preferences.get(REFRESH_TOKEN_KEY);
    await this.endSession();
    if (refreshToken) {
      await this.send(this.http.post<void>(`${this.authUrl}/logout`, { refreshToken })).catch(
        fallbackOnApiError(undefined),
      );
    }
  }

  // Cambiar la contraseña desde Perfil: el mismo código por correo que al
  // recuperarla, pero con el correo de la sesión. Con el token de renovación
  // de este dispositivo, la API mantiene esta sesión y cierra las demás
  requestPasswordChangeCode(): Promise<void> {
    const email = this.user()?.email ?? '';
    return this.send(this.http.post<void>(`${this.authUrl}/password-reset`, { email }));
  }
  verifyPasswordChangeCode(code: string): Promise<void> {
    const email = this.user()?.email ?? '';
    return this.send(
      this.http.post<void>(`${this.authUrl}/password-reset/verify`, { email, code }),
    );
  }

  async changePassword(code: string, password: string): Promise<void> {
    const email = this.user()?.email ?? '';
    const refreshToken = (await this.preferences.get(REFRESH_TOKEN_KEY)) ?? undefined;
    await this.send(
      this.http.post<void>(`${this.authUrl}/password-reset/confirm`, {
        email,
        code,
        password,
        refreshToken,
      }),
    );
  }

  // Al arrancar la app: si hay un token de renovación guardado, recupera la
  // sesión (la respuesta trae el usuario). Si ya no vale, se sigue sin sesión;
  // si no se puede comprobar (sin conexión, el servidor caído), se conserva y
  // queda marcada (isSessionUnreachable) para reintentarlo
  async restoreSession(): Promise<void> {
    if (!(await this.preferences.get(REFRESH_TOKEN_KEY))) {
      return;
    }
    try {
      await this.refreshAccessToken();
      this.unreachable.set(false);
    } catch (error) {
      if (!(error instanceof ApiError)) {
        throw error;
      }
      this.unreachable.set(error.code !== SESSION_ENDED_CODE);
    }
  }

  // Devuelve un token de acceso nuevo. Las llamadas simultáneas comparten la
  // misma renovación.
  refreshAccessToken(): Promise<string> {
    this.pendingRefresh ??= this.refreshInTurn().finally(() => {
      this.pendingRefresh = null;
    });
    return this.pendingRefresh;
  }

  // Renueva la sesión y devuelve su token de renovación: para las acciones que
  // cierran las demás sesiones y tienen que decir cuál es esta
  async renewRefreshToken(): Promise<string | null> {
    await this.refreshAccessToken();
    return this.preferences.get(REFRESH_TOKEN_KEY);
  }

  private refreshInTurn(): Promise<string> {
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(REFRESH_LOCK_NAME, () => this.refresh()) : this.refresh();
  }

  private async refresh(): Promise<string> {
    // Se lee dentro del turno: si otra pestaña acaba de renovar, es el suyo
    const refreshToken = await this.preferences.get(REFRESH_TOKEN_KEY);
    if (!refreshToken) {
      await this.endSession();
      throw new ApiError(SESSION_ENDED_CODE, 401);
    }
    try {
      const token = await this.send(
        this.http.post<AccessToken>(`${this.authUrl}/refresh`, { refreshToken }),
      );
      await this.startSession(token);
      return token.accessToken;
    } catch (error) {
      // Sesión caducada o anulada: hay que volver a iniciar sesión. Con otros
      // errores (p. ej. sin conexión) se conserva para reintentarlo después.
      if (error instanceof ApiError && error.code === SESSION_ENDED_CODE) {
        await this.endSession();
      }
      throw error;
    }
  }

  private async startSession(token: AccessToken): Promise<void> {
    this.accessToken = token.accessToken;
    await this.preferences.set(REFRESH_TOKEN_KEY, token.refreshToken);
    this.user.set(token.user);
    this.totpSetupRequired.set(token.isTotpSetupRequired);
  }

  private async endSession(): Promise<void> {
    this.accessToken = null;
    this.user.set(null);
    this.totpSetupRequired.set(false);
    this.unreachable.set(false);
    await this.preferences.remove(REFRESH_TOKEN_KEY);
    // Sin sesión no queda registro a medias: al volver, la pantalla del final
    // del registro no se abre con un estado viejo
    sessionStorage.removeItem(PENDING_EMAIL_KEY);
    sessionStorage.removeItem(NEW_ACCOUNT_KEY);
    // Los datos de la persona en el dispositivo (borrador, enlaces…)
    await clearUserDeviceData(this.preferences);
  }

  private async send<T>(request: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (error) {
      throw ApiError.fromHttpError(error);
    }
  }
}
