import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideTranslocoTestingSupport } from '../../../../core/i18n/testing-transloco';
import { ApiError } from '../../../../core/models/api-error.model';
import { FileSavePlugin } from '../../../../core/plugins/file-save-plugin';
import { TotpService } from '../../../../core/services/auth/totp.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { TotpSetup } from './totp-setup';

const ENROLLMENT = { secret: 'ABCDEFGHIJ', otpauthUri: 'otpauth://totp/x?secret=ABCDEFGHIJ' };
const PASSWORD_REQUIRED = new ApiError('PASSWORD_CONFIRMATION_REQUIRED', 403);

describe('TotpSetup', () => {
  let fixture: ComponentFixture<TotpSetup>;
  let setup: TotpSetup;
  const totp = { requestEmailCode: vi.fn(), start: vi.fn(), confirm: vi.fn() };
  const save = vi.fn();
  const showSuccess = vi.fn();

  beforeEach(() => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
    vi.resetAllMocks();
    totp.start.mockResolvedValue(ENROLLMENT);
    TestBed.configureTestingModule({
      imports: [TotpSetup],
      providers: [
        provideIonicAngular(),
        provideTranslocoTestingSupport(),
        { provide: TotpService, useValue: totp },
        { provide: FileSavePlugin, useValue: { save } },
        { provide: ToastService, useValue: { showSuccess } },
      ],
    });
  });

  async function open(): Promise<HTMLElement> {
    fixture = TestBed.createComponent(TotpSetup);
    setup = fixture.componentInstance;
    return render();
  }

  // Hasta el QR, con el código del correo
  async function openApp(): Promise<HTMLElement> {
    await open();
    setup.emailCode.setValue('654321');
    await setup.handleEmailCode();
    return render();
  }

  async function render(): Promise<HTMLElement> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('sends the email code right after the login, without the password', async () => {
    const element = await open();

    expect(totp.requestEmailCode).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(setup.view()).toBe('email');
    expect(setup.step()).toBe(1);
    expect(element.textContent).toMatch(/Reenviar código en \d\d:\d\d/);
  });

  it('shows the QR code after the code of the email', async () => {
    await open();
    await setup.handleEmailCode();
    expect(totp.start).not.toHaveBeenCalled();

    setup.emailCode.setValue('654321');
    await setup.handleEmailCode();
    const element = await render();

    expect(totp.start).toHaveBeenCalledWith('654321');
    expect(setup.view()).toBe('app');
    expect(setup.step()).toBe(2);
    expect(element.textContent).toContain('Si tienes otro dispositivo');
    expect(element.querySelector('app-qr-code path')?.getAttribute('d')).toMatch(/^M\d+ \d+h1v1/);
    expect(element.querySelector('code')?.textContent).toBe('ABCD EFGH IJ');
  });

  it('asks for the password in an older session, without counting it as a step', async () => {
    totp.requestEmailCode.mockRejectedValueOnce(PASSWORD_REQUIRED);
    let element = await open();
    expect(setup.view()).toBe('password');
    expect(setup.errorMessage()).toBeNull();
    expect(element.querySelector('app-step-indicator')).toBeNull();

    await setup.handlePassword();
    expect(setup.password.touched).toBe(true);
    expect(totp.requestEmailCode).toHaveBeenCalledTimes(1);

    setup.password.setValue('secret-password');
    await setup.handlePassword();
    element = await render();

    expect(totp.requestEmailCode).toHaveBeenLastCalledWith('secret-password');
    expect(setup.view()).toBe('email');
    // «Continuar» ha desaparecido: el foco va al paso
    expect(document.activeElement).toBe(element.querySelector('[aria-current="step"]'));

    // La contraseña se guarda para reenviar el código, solo hasta tener el QR
    setup.emailCode.setValue('654321');
    await setup.handleEmailCode();
    expect(setup.password.value).toBe('');
  });

  it('resends the email code once the wait is over', async () => {
    await open();
    await setup.handleResend();
    expect(totp.requestEmailCode).toHaveBeenCalledTimes(1);

    setup['resend'].countdown.seconds.set(0);
    const element = await render();
    expect(element.textContent).not.toContain('Reenviar código en');
    await setup.handleResend();

    expect(totp.requestEmailCode).toHaveBeenCalledTimes(2);
    expect(showSuccess).toHaveBeenCalledWith('Código enviado.');
    expect(setup['resend'].isBlocked()).toBe(true);
  });

  it('goes back to the password when the session gets old before resending', async () => {
    await open();
    setup['resend'].countdown.seconds.set(0);
    totp.requestEmailCode.mockRejectedValueOnce(PASSWORD_REQUIRED);

    await setup.handleResend();

    expect(setup.view()).toBe('password');
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('empties the field after a wrong email code, and allows a new one after too many', async () => {
    totp.start.mockRejectedValueOnce(new ApiError('INVALID_VERIFICATION_CODE', 400));
    await open();
    setup.emailCode.setValue('000000');
    await setup.handleEmailCode();
    expect(setup.view()).toBe('email');
    expect(setup.errorMessage()).not.toBeNull();
    expect(setup.emailCode.value).toBe('');
    expect(setup['resend'].isBlocked()).toBe(true);

    totp.start.mockRejectedValueOnce(new ApiError('TOO_MANY_ATTEMPTS', 429));
    setup.emailCode.setValue('000000');
    await setup.handleEmailCode();
    expect(setup['resend'].isBlocked()).toBe(false);
  });

  it('only talks about the password when it is wrong', async () => {
    totp.requestEmailCode
      .mockRejectedValueOnce(PASSWORD_REQUIRED)
      .mockRejectedValueOnce(new ApiError('INVALID_CREDENTIALS', 401));
    await open();
    setup.password.setValue('wrong-password');

    await setup.handlePassword();

    expect(setup.errorMessage()).toBe('La contraseña no es correcta.');
    expect(setup.view()).toBe('password');
  });

  it('can be retried when the email code is not sent', async () => {
    totp.requestEmailCode.mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', 500));
    await open();
    let element = await render();
    expect(setup.view()).toBe('starting');
    expect(element.querySelector('[role=alert]')).not.toBeNull();

    await setup.handleRetry();
    element = await render();

    expect(setup.view()).toBe('email');
    expect(setup.errorMessage()).toBeNull();
    expect(document.activeElement).toBe(element.querySelector('[aria-current="step"]'));
  });

  it('shows the recovery codes after the first code, and downloads them', async () => {
    totp.confirm.mockResolvedValue(['ABCDE-FGHIJ', 'KLMNO-PQRST']);
    await openApp();
    const finished = vi.fn();
    setup.finished.subscribe(finished);

    await setup.handleCode();
    expect(totp.confirm).not.toHaveBeenCalled();

    setup.code.setValue('123456');
    await setup.handleCode();
    const element = await render();

    expect(setup.step()).toBe(3);
    expect(element.querySelectorAll('.totp-setup__codes li')).toHaveLength(2);

    await setup.handleDownload();
    const [[file]] = save.mock.calls as [[{ content: string }]];
    expect(file.content).toContain('ABCDE-FGHIJ\nKLMNO-PQRST');
    expect(showSuccess).toHaveBeenCalled();

    const buttons = element.querySelectorAll<HTMLElement>('ion-button');
    buttons[buttons.length - 1].click();
    expect(finished).toHaveBeenCalled();
  });

  it('empties the field after a wrong code', async () => {
    totp.confirm.mockRejectedValue(new ApiError('INVALID_TOTP_CODE', 400));
    await openApp();
    setup.code.setValue('000000');

    await setup.handleCode();

    expect(setup.view()).toBe('app');
    expect(setup.errorMessage()).not.toBeNull();
    expect(setup.code.value).toBe('');
  });

  it('only offers to cancel where it is optional', async () => {
    let element = await open();
    expect(element.textContent).toContain('Cancelar');

    fixture.componentRef.setInput('isCancellable', false);
    element = await render();

    expect(element.textContent).not.toContain('Cancelar');
  });
});
