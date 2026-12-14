import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from './auth.service';
import { TotpService } from './totp.service';

const URL = '/api/users/me/totp';

describe('TotpService', () => {
  let totp: TotpService;
  let http: HttpTestingController;
  const renewRefreshToken = vi.fn();

  beforeEach(() => {
    renewRefreshToken.mockReset().mockResolvedValue('refresh-2');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { renewRefreshToken } },
      ],
    });
    totp = TestBed.inject(TotpService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the status', async () => {
    const status = totp.getStatus();
    http.expectOne({ method: 'GET', url: URL }).flush({ isEnabled: false });

    await expect(status).resolves.toEqual({ isEnabled: false });
  });

  it('asks for the email code without a password, or with it when the API asks for it', async () => {
    const first = totp.requestEmailCode();
    const request = http.expectOne({ method: 'POST', url: `${URL}/email-code` });
    expect(request.request.body).toEqual({ password: undefined });
    request.flush(
      { '@type': 'Error', code: 'PASSWORD_CONFIRMATION_REQUIRED' },
      { status: 403, statusText: 'Forbidden' },
    );
    await expect(first).rejects.toMatchObject({ code: 'PASSWORD_CONFIRMATION_REQUIRED' });

    const second = totp.requestEmailCode('secret-password');
    const retry = http.expectOne({ method: 'POST', url: `${URL}/email-code` });
    expect(retry.request.body).toEqual({ password: 'secret-password' });
    retry.flush(null, { status: 202, statusText: 'Accepted' });
    await expect(second).resolves.toBeNull();
  });

  it('starts with the code of the email', async () => {
    const enrollment = totp.start('123456');
    const request = http.expectOne({ method: 'POST', url: URL });
    expect(request.request.body).toEqual({ emailCode: '123456' });
    request.flush({ secret: 'ABC' });

    await expect(enrollment).resolves.toEqual({ secret: 'ABC' });
  });

  it('confirms with the renewed session, the one that stays open', async () => {
    const codes = totp.confirm('123456');
    const request = await vi.waitFor(() => http.expectOne(`${URL}/confirm`));
    expect(request.request.body).toEqual({ code: '123456', refreshToken: 'refresh-2' });
    request.flush({ recoveryCodes: ['ABCDE-FGHIJ'] });

    await expect(codes).resolves.toEqual(['ABCDE-FGHIJ']);
  });

  it('disables it with a recovery code', async () => {
    const disabled = totp.disable({ recoveryCode: 'ABCDE-FGHIJ' });
    const request = http.expectOne(`${URL}/disable`);
    expect(request.request.body).toEqual({ recoveryCode: 'ABCDE-FGHIJ' });
    request.flush(null);

    await expect(disabled).resolves.toBeNull();
  });
});
