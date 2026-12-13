import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideTranslocoTestingSupport } from '../../../core/i18n/testing-transloco';
import { ApiError } from '../../../core/models/api-error.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { BiometricLoginService } from '../../../core/services/auth/biometric-login.service';
import { ConfirmService } from '../../../core/services/ui/confirm.service';
import { AppContextService } from '../../../core/services/ui/app-context.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { LoginPage } from './login.page';

const CREDENTIALS = { email: 'ana@ual.es', password: 'una-contraseña' };

describe('LoginPage', () => {
  let fixture: ComponentFixture<LoginPage>;
  let page: LoginPage;
  let showError: ReturnType<typeof vi.fn>;
  let showSuccess: ReturnType<typeof vi.fn>;
  let login: ReturnType<typeof vi.fn>;
  let resendVerificationCode: ReturnType<typeof vi.fn>;
  let setPendingVerificationEmail: ReturnType<typeof vi.fn>;
  let entryPath: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;
  const ask = vi.fn();
  const isTotpPending = signal(false);
  const cancelTotpLogin = vi.fn();
  const enabledEmail = signal<string | null>(null);
  const biometric = {
    load: vi.fn(),
    enabledEmail,
    isEnabled: () => enabledEmail() !== null,
    shouldOffer: vi.fn(),
    enable: vi.fn(),
    decline: vi.fn(),
    login: vi.fn(),
  };

  beforeEach(async () => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
    vi.clearAllMocks();
    enabledEmail.set(null);
    isTotpPending.set(false);
    biometric.shouldOffer.mockResolvedValue(false);
    showError = vi.fn().mockResolvedValue(undefined);
    showSuccess = vi.fn().mockResolvedValue(undefined);
    login = vi.fn().mockResolvedValue({ profiles: ['passenger'] });
    resendVerificationCode = vi.fn().mockResolvedValue(undefined);
    setPendingVerificationEmail = vi.fn();
    entryPath = vi.fn().mockResolvedValue('/tabs');
    TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideIonicAngular(),
        provideRouter([]),
        provideTranslocoTestingSupport(),
        { provide: ToastService, useValue: { showError, showSuccess } },
        { provide: AppContextService, useValue: { entryPath } },
        { provide: BiometricLoginService, useValue: biometric },
        { provide: ConfirmService, useValue: { ask } },
        {
          provide: AuthService,
          useValue: {
            login,
            resendVerificationCode,
            setPendingVerificationEmail,
            isTotpPending,
            cancelTotpLogin,
          },
        },
      ],
    });
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(LoginPage);
    page = fixture.componentInstance;
    await fixture.whenStable();
  });

  async function submit(returnUrl?: string): Promise<void> {
    if (returnUrl !== undefined) {
      fixture.componentRef.setInput('returnUrl', returnUrl);
    }
    page.form.setValue(CREDENTIALS);
    await page.handleSubmit();
    await fixture.whenStable();
  }

  it('does not send an invalid form and marks its fields', async () => {
    page.form.setValue({ email: 'no-es-un-correo', password: '' });

    await page.handleSubmit();

    expect(login).not.toHaveBeenCalled();
    expect(page.form.controls.email.touched).toBe(true);
    expect(page.form.controls.email.hasError('email')).toBe(true);
    expect(page.form.controls.password.hasError('required')).toBe(true);
  });

  it('does not call the server with an email from outside the UAL', async () => {
    page.form.setValue({ email: 'ana@gmail.com', password: 'una-contraseña' });

    await page.handleSubmit();

    expect(login).not.toHaveBeenCalled();
    expect(page.emailErrorKey()).toBe('auth.validation.emailDomain');
  });

  it('logs in and goes to the home page', async () => {
    await submit();

    expect(login).toHaveBeenCalledWith(CREDENTIALS);
    expect(navigateByUrl).toHaveBeenCalledWith('/tabs');
    expect(page.isSubmitting()).toBe(false);
  });

  it('asks for the code before going in when there is two-factor authentication', async () => {
    login.mockImplementation(() => {
      isTotpPending.set(true);
      return Promise.resolve(null);
    });

    await submit();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('app-totp-step')).not.toBeNull();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(biometric.shouldOffer).not.toHaveBeenCalled();

    // Con el código correcto: se ofrece la huella y se entra
    await page.handleLoggedIn();
    expect(biometric.shouldOffer).toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/tabs');

    fixture.destroy();
    expect(cancelTotpLogin).toHaveBeenCalled();
  });

  it('moves the focus to the title when going back from the code', async () => {
    isTotpPending.set(true);
    fixture.detectChanges();
    isTotpPending.set(false);

    page.handleTotpCancelled();
    fixture.detectChanges();
    await fixture.whenStable();

    const heading = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(heading).not.toBeNull();
    expect(document.activeElement).toBe(heading);
  });

  it('keeps «Entrar» enabled, also with the form empty', () => {
    fixture.detectChanges();
    const submitButton = fixture.nativeElement.querySelector(
      'ion-button[type="submit"]',
    ) as HTMLIonButtonElement;

    expect(submitButton.disabled).toBe(false);
  });

  it('ignores a second submit while the first one is being sent', async () => {
    page.form.setValue(CREDENTIALS);
    page.isSubmitting.set(true);

    await page.handleSubmit();

    expect(login).not.toHaveBeenCalled();
  });

  // El administrador que solo es administrador entra en el panel
  it('goes to the entry of the account without a return address', async () => {
    entryPath.mockResolvedValue('/admin');

    await submit();

    expect(navigateByUrl).toHaveBeenCalledWith('/admin');
  });

  it('goes back to the page that was requested', async () => {
    await submit('/trips/new');

    expect(navigateByUrl).toHaveBeenCalledWith('/trips/new');
  });

  it('ignores a return address outside the app', async () => {
    await submit('//malicioso.example.com');

    expect(navigateByUrl).toHaveBeenCalledWith('/tabs');
  });

  it('shows wrong credentials in the form', async () => {
    login.mockRejectedValue(new ApiError('INVALID_CREDENTIALS', 401));

    await submit();

    expect(showError).toHaveBeenCalledWith('Correo o contraseña incorrectos.');
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(page.isSubmitting()).toBe(false);
  });

  it('tells how long to wait when the email is locked', async () => {
    login.mockRejectedValue(new ApiError('TOO_MANY_LOGIN_ATTEMPTS', 429));

    await submit();

    expect(showError).toHaveBeenCalledWith(
      'Demasiados intentos fallidos. Vuelve a probar en 5 minutos.',
    );
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('places the sign-in action before the forgot-password link', () => {
    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('form ion-button'),
    );

    expect(buttons[0].getAttribute('type')).toBe('submit');
    expect(buttons[1].getAttribute('routerLink')).toBe('/auth/forgot-password');
  });

  it('sends a new code and goes to verify the email when it is not verified yet', async () => {
    login.mockRejectedValue(new ApiError('EMAIL_NOT_VERIFIED', 403));

    await submit();

    expect(setPendingVerificationEmail).toHaveBeenCalledWith('ana@ual.es', false);
    expect(resendVerificationCode).toHaveBeenCalledWith('ana@ual.es');
    expect(navigateByUrl).toHaveBeenCalledWith('/auth/verify');
    expect(showError).not.toHaveBeenCalled();
  });

  it('shows and hides the password, with a Spanish name for screen readers', async () => {
    const root = fixture.nativeElement as HTMLElement;
    const password = root.querySelector<HTMLIonInputElement>(
      'ion-input[formControlName="password"]',
    );
    const toggle = root.querySelector<HTMLElement>('.auth-password-toggle');
    expect(password?.type).toBe('password');
    expect(toggle?.getAttribute('aria-label')).toBe('Mostrar contraseña');
    // Con el teclado se llega a él tras el campo (WCAG 2.1.1)
    expect(toggle?.hasAttribute('tabindex')).toBe(false);

    toggle?.click();
    await fixture.whenStable();

    expect(password?.type).toBe('text');
    expect(toggle?.getAttribute('aria-label')).toBe('Ocultar contraseña');
  });

  describe('fingerprint sign-in', () => {
    it('offers it after signing in with the password and turns it on', async () => {
      biometric.shouldOffer.mockResolvedValue(true);
      ask.mockResolvedValue(true);
      biometric.enable.mockResolvedValue(true);

      await submit();

      expect(biometric.enable).toHaveBeenCalledWith(CREDENTIALS);
      expect(showSuccess).toHaveBeenCalled();
      expect(navigateByUrl).toHaveBeenCalledWith('/tabs');
    });

    it('remembers a refusal and still goes in when saving fails', async () => {
      biometric.shouldOffer.mockResolvedValue(true);
      ask.mockResolvedValueOnce(false);
      await submit();
      expect(biometric.decline).toHaveBeenCalledWith('ana@ual.es');
      expect(biometric.enable).not.toHaveBeenCalled();

      ask.mockResolvedValueOnce(true);
      biometric.enable.mockRejectedValueOnce(new Error('Keystore failed'));
      await submit();
      expect(showError).toHaveBeenCalled();
      expect(navigateByUrl).toHaveBeenCalledTimes(2);
    });

    it('shows the button with the account only when it is on', async () => {
      const root = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
      expect(root.querySelector('.login__biometric')).toBeNull();

      enabledEmail.set('ana@ual.es');
      fixture.detectChanges();
      expect(root.querySelector('.login__biometric')?.textContent).toContain('ana@ual.es');
    });

    it('signs in with the fingerprint and goes to the entry', async () => {
      enabledEmail.set('ana@ual.es');
      biometric.login.mockResolvedValue({ id: 'u1' });

      await page.handleBiometricLogin();

      expect(navigateByUrl).toHaveBeenCalledWith('/tabs');
      expect(page.isSubmitting()).toBe(false);
    });

    it('stays when cancelled, and says so when it was turned off', async () => {
      enabledEmail.set('ana@ual.es');
      biometric.login.mockResolvedValue(null);
      await page.handleBiometricLogin();
      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(showError).not.toHaveBeenCalled();

      enabledEmail.set(null);
      await page.handleBiometricLogin();
      expect(showError).toHaveBeenCalledTimes(1);
    });

    it('explains a changed password and other errors', async () => {
      biometric.login.mockRejectedValueOnce(new ApiError('INVALID_CREDENTIALS', 401));
      await page.handleBiometricLogin();
      biometric.login.mockRejectedValueOnce(new ApiError('ACCOUNT_DISABLED', 403));
      await page.handleBiometricLogin();

      expect(showError).toHaveBeenCalledTimes(2);
      expect(showError.mock.calls[0][0]).not.toBe(showError.mock.calls[1][0]);
    });
  });
});
