import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ApiError, NETWORK_ERROR } from '../../models/api-error.model';
import { AccessToken, RegisterRequest } from '../../models/auth.model';
import { User } from '../../models/user.model';
import { PreferencesPlugin } from '../../plugins/preferences-plugin';
import { AuthService } from './auth.service';

const REFRESH_TOKEN_KEY = 'auth.refresh-token';

const USER: User = {
  '@type': 'User',
  id: 'user-1',
  href: '/api/users/user-1',
  firstName: 'Ana',
  lastName: 'García',
  email: 'ana@ual.es',
  phone: '+34600123456',
  profiles: ['passenger'],
  activeMode: null,
};

function accessToken(suffix: string): AccessToken {
  return {
    '@type': 'AccessToken',
    accessToken: `access-${suffix}`,
    tokenType: 'Bearer',
    expiresIn: 900,
    refreshToken: `refresh-${suffix}`,
    refreshTokenExpiresAt: '2026-11-01T00:00:00.000Z',
    user: USER,
    isTotpSetupRequired: false,
  };
}

// Preferences en memoria (sin Capacitor)
class FakePreferences {
  readonly values = new Map<string, string>();
  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }
  async remove(key: string): Promise<void> {
    this.values.delete(key);
  }
  async keys(): Promise<string[]> {
    return [...this.values.keys()];
  }
}

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let preferences: FakePreferences;

  // El servicio lee Preferences (asíncrono) antes de hacer la petición
  const expectRequest = (url: string): Promise<TestRequest> =>
    vi.waitFor(() => http.expectOne(url));

  beforeEach(() => {
    preferences = new FakePreferences();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PreferencesPlugin, useValue: preferences },
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    sessionStorage.clear();
    http.verify();
    vi.unstubAllGlobals();
  });

  describe('two-factor authentication', () => {
    async function loginWithTotp(): Promise<void> {
      const login = auth.login({ email: 'ana@ual.es', password: 'secret' });
      (await expectRequest('/api/auth/login')).flush({
        '@type': 'TotpChallenge',
        challengeToken: 'challenge-1',
        expiresIn: 300,
      });
      await expect(login).resolves.toBeNull();
    }

    it('waits for the code without opening the session', async () => {
      await loginWithTotp();

      expect(auth.isTotpPending()).toBe(true);
      expect(auth.isLoggedIn()).toBe(false);
      expect(preferences.values.has(REFRESH_TOKEN_KEY)).toBe(false);

      auth.cancelTotpLogin();
      expect(auth.isTotpPending()).toBe(false);
    });

    it('opens the session with the code', async () => {
      await loginWithTotp();

      const completed = auth.completeTotpLogin({ code: '123456' });
      const request = await expectRequest('/api/auth/login/totp');
      expect(request.request.body).toEqual({ challengeToken: 'challenge-1', code: '123456' });
      request.flush(accessToken('1'));

      await expect(completed).resolves.toEqual(USER);
      expect(auth.isLoggedIn()).toBe(true);
      expect(auth.isTotpPending()).toBe(false);
    });

    it('can try another code after a wrong one', async () => {
      await loginWithTotp();

      const completed = auth.completeTotpLogin({ code: '000000' });
      (await expectRequest('/api/auth/login/totp')).flush(
        { '@type': 'Error', code: 'INVALID_TOTP_CODE' },
        { status: 400, statusText: 'Bad Request' },
      );

      await expect(completed).rejects.toMatchObject({ code: 'INVALID_TOTP_CODE' });
      expect(auth.isTotpPending()).toBe(true);
      expect(auth.isLoggedIn()).toBe(false);
    });

    it('knows that it has to be set up until the session is renewed', async () => {
      const login = auth.login({ email: 'ana@ual.es', password: 'secret' });
      (await expectRequest('/api/auth/login')).flush({
        ...accessToken('1'),
        isTotpSetupRequired: true,
      });
      await login;
      expect(auth.isTotpSetupRequired()).toBe(true);

      const renewed = auth.renewRefreshToken();
      (await expectRequest('/api/auth/refresh')).flush(accessToken('2'));

      await expect(renewed).resolves.toBe('refresh-2');
      expect(auth.isTotpSetupRequired()).toBe(false);
    });
  });

  describe('login', () => {
    it('starts the session: user, access token in memory and refresh token stored', async () => {
      const login = auth.login({ email: 'ana@ual.es', password: 'secret' });
      const request = await expectRequest('/api/auth/login');
      expect(request.request.body).toEqual({ email: 'ana@ual.es', password: 'secret' });
      request.flush(accessToken('1'));

      await expect(login).resolves.toEqual(USER);
      expect(auth.isLoggedIn()).toBe(true);
      expect(auth.currentUser()).toEqual(USER);
      expect(auth.getAccessToken()).toBe('access-1');
      expect(preferences.values.get(REFRESH_TOKEN_KEY)).toBe('refresh-1');
    });

    it('replaces the current user after editing the profile', async () => {
      const login = auth.login({ email: 'ana@ual.es', password: 'secret' });
      (await expectRequest('/api/auth/login')).flush(accessToken('1'));
      await login;

      auth.updateUser({ ...USER, bio: 'Voy a la UAL desde Roquetas' });

      expect(auth.currentUser()?.bio).toBe('Voy a la UAL desde Roquetas');
    });

    it('rejects with the API error and does not start a session', async () => {
      const login = auth.login({ email: 'ana@ual.es', password: 'wrong' });
      (await expectRequest('/api/auth/login')).flush(
        { code: 'INVALID_CREDENTIALS' },
        { status: 401, statusText: 'Unauthorized' },
      );

      await expect(login).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', status: 401 });
      expect(auth.isLoggedIn()).toBe(false);
      expect(preferences.values.has(REFRESH_TOKEN_KEY)).toBe(false);
    });
  });

  it('starts the registration without starting a session', async () => {
    const request: RegisterRequest = {
      firstName: 'Ana',
      lastName: 'García',
      email: 'ana@ual.es',
      password: 'secret',
      phone: '+34600123456',
      acceptedTerms: true,
    };
    const register = auth.register(request);
    const httpRequest = await expectRequest('/api/auth/register');
    expect(httpRequest.request.body).toEqual({ language: 'es', ...request });
    httpRequest.flush(null, { status: 202, statusText: 'Accepted' });

    await expect(register).resolves.toBeUndefined();
    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.getPendingVerificationEmail()).toBe('ana@ual.es');
  });

  describe('email verification', () => {
    it('remembers whether the pending code comes from a new account', () => {
      auth.setPendingVerificationEmail('ana@ual.es', true);
      expect(auth.isNewAccount()).toBe(true);

      auth.setPendingVerificationEmail('ana@ual.es', false);
      expect(auth.isNewAccount()).toBe(false);
    });

    it('verifies the email, starts the session and forgets the pending email', async () => {
      auth.setPendingVerificationEmail('ana@ual.es', false);
      const verify = auth.verifyEmail({ email: 'ana@ual.es', code: '042137' });
      const request = await expectRequest('/api/auth/verify-email');
      expect(request.request.body).toEqual({ email: 'ana@ual.es', code: '042137' });
      request.flush(accessToken('1'));

      await expect(verify).resolves.toEqual(USER);
      expect(auth.isLoggedIn()).toBe(true);
      expect(preferences.values.get(REFRESH_TOKEN_KEY)).toBe('refresh-1');
      expect(auth.getPendingVerificationEmail()).toBeNull();
    });

    it('rejects a wrong code without starting a session', async () => {
      const verify = auth.verifyEmail({ email: 'ana@ual.es', code: '000000' });
      (await expectRequest('/api/auth/verify-email')).flush(
        { code: 'INVALID_VERIFICATION_CODE' },
        { status: 400, statusText: 'Bad Request' },
      );

      await expect(verify).rejects.toMatchObject({ code: 'INVALID_VERIFICATION_CODE' });
      expect(auth.isLoggedIn()).toBe(false);
    });

    it('asks for a new code', async () => {
      const resend = auth.resendVerificationCode('ana@ual.es');
      const request = await expectRequest('/api/auth/verify-email/resend');
      expect(request.request.body).toEqual({ email: 'ana@ual.es' });
      request.flush(null, { status: 202, statusText: 'Accepted' });

      await expect(resend).resolves.toBeNull();
    });
  });

  describe('hasProfile', () => {
    it('is false without a session', () => {
      expect(auth.hasProfile('passenger')).toBe(false);
    });

    it('checks the profiles of the current user', async () => {
      const login = auth.login({ email: 'ana@ual.es', password: 'secret' });
      (await expectRequest('/api/auth/login')).flush(accessToken('1'));
      await login;

      expect(auth.hasProfile('passenger')).toBe(true);
      expect(auth.hasProfile('driver')).toBe(false);
    });
  });

  describe('logout', () => {
    it('ends the session and revokes the refresh token on the server', async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      const logout = auth.logout();
      const request = await expectRequest('/api/auth/logout');
      expect(request.request.body).toEqual({ refreshToken: 'refresh-1' });
      request.flush(null, { status: 204, statusText: 'No Content' });

      await logout;
      expect(auth.isLoggedIn()).toBe(false);
      expect(auth.getAccessToken()).toBeNull();
      expect(preferences.values.has(REFRESH_TOKEN_KEY)).toBe(false);
    });

    // En un dispositivo compartido no queda nada de la persona, aunque no haya
    // abierto las pantallas que lo guardan; lo del dispositivo se conserva
    it("removes the user's data from the device and keeps the device's own", async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      preferences.values.set('trips.publish-draft', '{}');
      preferences.values.set('matching.usual-trip', '{}');
      preferences.values.set('publish.default-vehicle', 'vehicle-1');
      preferences.values.set('trip-live-share:trip-1', 'https://example.test/seguir/abc');
      preferences.values.set('theme', 'dark');
      preferences.values.set('permissions.intro-shown', 'true');
      sessionStorage.setItem('matching.trip-search', '{}');

      const logout = auth.logout();
      (await expectRequest('/api/auth/logout')).flush(null, {
        status: 204,
        statusText: 'No Content',
      });
      await logout;

      expect([...preferences.values.keys()]).toEqual(['theme', 'permissions.intro-shown']);
      expect(sessionStorage.getItem('matching.trip-search')).toBeNull();
    });

    it('ends the local session even if the server cannot be reached', async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      const logout = auth.logout();
      (await expectRequest('/api/auth/logout')).error(new ProgressEvent('error'));

      await expect(logout).resolves.toBeUndefined();
      expect(preferences.values.has(REFRESH_TOKEN_KEY)).toBe(false);
    });

    it('does not call the server when there is no session', async () => {
      await auth.logout();

      expect(http.match('/api/auth/logout')).toHaveLength(0);
    });

    it('runs the tasks registered before logging out, even if one fails', async () => {
      const reportError = vi.spyOn(globalThis, 'reportError').mockImplementation(() => undefined);
      const order: string[] = [];
      auth.onBeforeLogout(() => {
        order.push('push');
        return Promise.reject(new Error('offline'));
      });
      auth.onBeforeLogout(() => {
        order.push('other');
        return Promise.resolve();
      });

      await expect(auth.logout()).resolves.toBeUndefined();

      expect(order).toEqual(['push', 'other']);
      expect(reportError).toHaveBeenCalledWith(new Error('offline'));
      reportError.mockRestore();
      expect(auth.isLoggedIn()).toBe(false);
    });
  });

  describe('restoreSession', () => {
    it('does nothing when no refresh token is stored', async () => {
      await auth.restoreSession();

      expect(http.match('/api/auth/refresh')).toHaveLength(0);
      expect(auth.isLoggedIn()).toBe(false);
    });

    it('renews the stored session, which brings the user', async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      const restore = auth.restoreSession();
      const request = await expectRequest('/api/auth/refresh');
      expect(request.request.body).toEqual({ refreshToken: 'refresh-1' });
      request.flush(accessToken('2'));

      await restore;
      expect(auth.currentUser()).toEqual(USER);
      expect(auth.getAccessToken()).toBe('access-2');
      expect(preferences.values.get(REFRESH_TOKEN_KEY)).toBe('refresh-2');
    });

    it('forgets a session that can no longer be renewed', async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      const restore = auth.restoreSession();
      (await expectRequest('/api/auth/refresh')).flush(
        { code: 'INVALID_REFRESH_TOKEN' },
        { status: 401, statusText: 'Unauthorized' },
      );

      await expect(restore).resolves.toBeUndefined();
      expect(auth.isLoggedIn()).toBe(false);
      expect(auth.isSessionUnreachable()).toBe(false);
      expect(preferences.values.has(REFRESH_TOKEN_KEY)).toBe(false);
    });

    it("also removes the user's data from the device when the session expires", async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      preferences.values.set('trips.publish-draft', '{}');
      const restore = auth.restoreSession();
      (await expectRequest('/api/auth/refresh')).flush(
        { code: 'INVALID_REFRESH_TOKEN' },
        { status: 401, statusText: 'Unauthorized' },
      );
      await restore;

      expect(preferences.values.has('trips.publish-draft')).toBe(false);
    });

    it('keeps the stored session when offline, to try again later', async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      const restore = auth.restoreSession();
      (await expectRequest('/api/auth/refresh')).error(new ProgressEvent('error'));

      await expect(restore).resolves.toBeUndefined();
      expect(auth.isLoggedIn()).toBe(false);
      // Marcada: los guards esperan con la ventana «Sin conexión»
      expect(auth.isSessionUnreachable()).toBe(true);
      expect(preferences.values.get(REFRESH_TOKEN_KEY)).toBe('refresh-1');
    });

    it('clears the mark once the session is back', async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      const offline = auth.restoreSession();
      (await expectRequest('/api/auth/refresh')).error(new ProgressEvent('error'));
      await offline;

      const online = auth.restoreSession();
      (await expectRequest('/api/auth/refresh')).flush(accessToken('2'));
      await online;

      expect(auth.isLoggedIn()).toBe(true);
      expect(auth.isSessionUnreachable()).toBe(false);
    });
  });

  describe('refreshAccessToken', () => {
    it('makes a single request for simultaneous calls', async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      const first = auth.refreshAccessToken();
      const second = auth.refreshAccessToken();
      (await expectRequest('/api/auth/refresh')).flush(accessToken('2'));

      await expect(first).resolves.toBe('access-2');
      await expect(second).resolves.toBe('access-2');
    });

    it('fails with INVALID_REFRESH_TOKEN when there is no stored session', async () => {
      await expect(auth.refreshAccessToken()).rejects.toMatchObject({
        code: 'INVALID_REFRESH_TOKEN',
      });
      expect(http.match('/api/auth/refresh')).toHaveLength(0);
    });

    it('rejects with an ApiError when the server cannot be reached', async () => {
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');
      const refresh = auth.refreshAccessToken();
      (await expectRequest('/api/auth/refresh')).error(new ProgressEvent('error'));

      await expect(refresh).rejects.toBeInstanceOf(ApiError);
      await expect(refresh).rejects.toMatchObject({ code: NETWORK_ERROR });
    });

    it('takes turns with other tabs and uses the token stored by them', async () => {
      // Otra pestaña renovó mientras esta esperaba su turno: guardó refresh-2
      const request = vi.fn(async (_name: string, callback: () => Promise<string>) => {
        preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-2');
        return callback();
      });
      vi.stubGlobal('navigator', { locks: { request } });
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-1');

      const refresh = auth.refreshAccessToken();
      const httpRequest = await expectRequest('/api/auth/refresh');
      expect(httpRequest.request.body).toEqual({ refreshToken: 'refresh-2' });
      httpRequest.flush(accessToken('3'));

      await expect(refresh).resolves.toBe('access-3');
      expect(request).toHaveBeenCalledWith('carpooling-ual.auth-refresh', expect.any(Function));
    });
  });
  describe('change password in profile', () => {
    it('requests password change code using current user email', async () => {
      auth.updateUser(USER);
      const reqPromise = auth.requestPasswordChangeCode();
      const req = await expectRequest('/api/auth/password-reset');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ email: 'ana@ual.es' });
      req.flush(null);

      await expect(reqPromise).resolves.toBeNull();
    });
    it('verifies password change code using current user email and code', async () => {
      auth.updateUser(USER);
      const reqPromise = auth.verifyPasswordChangeCode('123456');
      const req = await expectRequest('/api/auth/password-reset/verify');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ email: 'ana@ual.es', code: '123456' });
      req.flush(null);

      await expect(reqPromise).resolves.toBeNull();
    });

    it('changes password passing email, code, new password and stored refreshToken', async () => {
      auth.updateUser(USER);
      preferences.values.set(REFRESH_TOKEN_KEY, 'refresh-stored');
      const changePromise = auth.changePassword('123456', 'newPassword123');
      const req = await expectRequest('/api/auth/password-reset/confirm');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        email: 'ana@ual.es',
        code: '123456',
        password: 'newPassword123',
        refreshToken: 'refresh-stored',
      });
      req.flush(null);

      await expect(changePromise).resolves.toBeUndefined();
    });
  });
});
