import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideTranslocoTestingSupport } from '../../../core/i18n/testing-transloco';
import { ApiError } from '../../../core/models/api-error.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { VerifyPage } from './verify.page';

describe('VerifyPage', () => {
  let fixture: ComponentFixture<VerifyPage>;
  let page: VerifyPage;
  let showError: ReturnType<typeof vi.fn>;
  let showSuccess: ReturnType<typeof vi.fn>;
  let verifyEmail: ReturnType<typeof vi.fn>;
  let resendVerificationCode: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;
  let pendingEmail: string | null;
  // Si viene del registro (cuenta nueva) o de entrar con una sin verificar
  let isNewAccount: boolean;

  beforeEach(() => {
    isNewAccount = true;
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
    vi.useFakeTimers();
    showError = vi.fn().mockResolvedValue(undefined);
    showSuccess = vi.fn().mockResolvedValue(undefined);
    verifyEmail = vi.fn().mockResolvedValue({});
    resendVerificationCode = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [VerifyPage],
      providers: [
        provideIonicAngular(),
        provideRouter([]),
        provideTranslocoTestingSupport(),
        { provide: ToastService, useValue: { showError, showSuccess } },
        {
          provide: AuthService,
          useValue: {
            verifyEmail,
            resendVerificationCode,
            getPendingVerificationEmail: () => pendingEmail,
            isNewAccount: () => isNewAccount,
          },
        },
      ],
    });
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => vi.useRealTimers());

  function open(email: string | null): void {
    pendingEmail = email;
    fixture = TestBed.createComponent(VerifyPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  }

  // La barra dice el flujo y el h1, la acción (no el mismo texto dos veces)
  it('names the flow in the bar: creating the account or signing in', () => {
    open('ana@ual.es');
    const bar = (): string | undefined =>
      (fixture.nativeElement as HTMLElement).querySelector('.top-bar__title')?.textContent?.trim();

    expect(bar()).toBe('Crear cuenta');
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain(
      'Verifica tu correo',
    );

    isNewAccount = false;
    open('ana@ual.es');
    expect(bar()).toBe('Acceso');
  });

  it('goes back to the login without a pending email', () => {
    open(null);

    expect(navigateByUrl).toHaveBeenCalledWith('/auth/login');
  });

  it('verifies the code and goes to the account screen', async () => {
    open('mario.perez@ual.es');
    page.form.setValue({ code: '284619' });

    await page.handleSubmit();

    expect(verifyEmail).toHaveBeenCalledWith({ email: 'mario.perez@ual.es', code: '284619' });
    expect(navigateByUrl).toHaveBeenCalledWith('/account-created');
  });

  it('explains a wrong code and empties the boxes', async () => {
    verifyEmail.mockRejectedValue(new ApiError('INVALID_VERIFICATION_CODE', 400));
    open('mario.perez@ual.es');
    page.form.setValue({ code: '284610' });

    await page.handleSubmit();

    expect(showError).toHaveBeenCalledWith(
      'Ese código no es válido. Revisa los 6 dígitos o pide uno nuevo.',
    );
    expect(page.form.controls.code.value).toBe('');
  });

  it('locks the code after 3 wrong attempts until a new one is requested', async () => {
    verifyEmail.mockRejectedValue(new ApiError('TOO_MANY_ATTEMPTS', 429));
    open('mario.perez@ual.es');
    page.form.setValue({ code: '284610' });

    await page.handleSubmit();

    expect(page.isLocked()).toBe(true);
    expect(page.form.controls.code.disabled).toBe(true);

    // Pasa la espera de un minuto: antes, «Reenviar código» no hace nada
    vi.advanceTimersByTime(60_000);
    await page.handleResend();

    expect(page.isLocked()).toBe(false);
    expect(page.form.controls.code.enabled).toBe(true);
  });

  it('disables code entry for the server-provided OTP lock and unlocks when it expires', async () => {
    verifyEmail.mockRejectedValue(
      new ApiError('OTP_SEND_RATE_LIMITED', 429, { retryAfterSeconds: 2 }),
    );
    open('mario.perez@ual.es');
    page.form.setValue({ code: '284610' });

    await page.handleSubmit();
    expect(page.isRateLimited()).toBe(true);
    expect(page.form.controls.code.disabled).toBe(true);
    expect(page.secondsToResend()).toBe(2);

    vi.advanceTimersByTime(2_000);
    fixture.detectChanges();
    expect(page.isRateLimited()).toBe(false);
    expect(page.form.controls.code.enabled).toBe(true);
  });

  it('applies the OTP lock when resending is rate limited', async () => {
    resendVerificationCode.mockRejectedValue(
      new ApiError('OTP_SEND_RATE_LIMITED', 429, { retryAfterSeconds: 45 }),
    );
    open('mario.perez@ual.es');

    // Pasa la espera de un minuto: antes, «Reenviar código» no hace nada
    vi.advanceTimersByTime(60_000);
    await page.handleResend();

    expect(page.isRateLimited()).toBe(true);
    expect(page.form.controls.code.disabled).toBe(true);
    expect(page.secondsToResend()).toBe(45);
  });

  it('lets ask for a new code after a minute and starts counting again', async () => {
    open('mario.perez@ual.es');
    expect(page.resendTime()).toBe('01:00');

    vi.advanceTimersByTime(18_000);
    expect(page.resendTime()).toBe('00:42');

    vi.advanceTimersByTime(42_000);
    expect(page.resendTime()).toBe('00:00');

    await page.handleResend();

    expect(resendVerificationCode).toHaveBeenCalledWith('mario.perez@ual.es');
    // Confirmación en cada reenvío, con un aviso (lo anuncia el lector)
    expect(showSuccess).toHaveBeenCalledWith('Te hemos enviado un código nuevo.');
    expect(page.secondsToResend()).toBe(60);
  });

  it('ignores «Reenviar código» while the wait is running, without disabling it', async () => {
    open('mario.perez@ual.es');

    expect(page.isResendBlocked()).toBe(true);
    await page.handleResend();

    expect(resendVerificationCode).not.toHaveBeenCalled();
    const resend = fixture.nativeElement.querySelector('ion-button.auth-resend') as HTMLElement;
    expect(resend.hasAttribute('disabled')).toBe(false);
    expect(resend.classList).toContain('auth-resend--blocked');
  });
});
