import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideTranslocoTestingSupport } from '../../../../core/i18n/testing-transloco';
import { ApiError } from '../../../../core/models/api-error.model';
import { AuthService } from '../../../../core/services/auth/auth.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { TotpStep } from './totp-step';

describe('TotpStep', () => {
  let fixture: ComponentFixture<TotpStep>;
  let step: TotpStep;
  const completeTotpLogin = vi.fn();
  const cancelTotpLogin = vi.fn();
  const showError = vi.fn();
  const verified = vi.fn();
  const cancelled = vi.fn();

  beforeEach(async () => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [TotpStep],
      providers: [
        provideIonicAngular(),
        provideTranslocoTestingSupport(),
        { provide: AuthService, useValue: { completeTotpLogin, cancelTotpLogin } },
        { provide: ToastService, useValue: { showError } },
      ],
    });
    fixture = TestBed.createComponent(TotpStep);
    step = fixture.componentInstance;
    step.verified.subscribe(verified);
    step.cancelled.subscribe(cancelled);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('logs in with the code of the app', async () => {
    await step.handleCode();
    expect(completeTotpLogin).not.toHaveBeenCalled();

    step.code.setValue('123456');
    await step.handleCode();

    expect(completeTotpLogin).toHaveBeenCalledWith({ code: '123456' });
    expect(verified).toHaveBeenCalled();
  });

  it('logs in with a recovery code', async () => {
    step.toggleRecovery();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('form')).not.toBeNull();

    await step.handleRecoveryCode();
    expect(step.recoveryCode.touched).toBe(true);
    step.recoveryCode.setValue(' abcde-fghij ');
    await step.handleRecoveryCode();

    expect(completeTotpLogin).toHaveBeenCalledWith({ recoveryCode: 'abcde-fghij' });
    expect(verified).toHaveBeenCalled();
  });

  it('explains what to do without the codes either, only where they are asked for', () => {
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).not.toContain('administrador principal');

    step.toggleRecovery();
    fixture.detectChanges();

    expect(element.textContent).toContain('Pide al administrador principal');
  });

  it('can try again after a wrong code, with a different message for each kind', async () => {
    completeTotpLogin.mockRejectedValue(new ApiError('INVALID_TOTP_CODE', 400));
    step.code.setValue('000000');
    await step.handleCode();
    step.recoveryCode.setValue('AAAAA-AAAAA');
    await step.handleRecoveryCode();

    const [[codeError], [recoveryError]] = showError.mock.calls as [[string], [string]];
    expect(recoveryError).not.toBe(codeError);
    expect(step.code.value).toBe('');
    expect(cancelTotpLogin).not.toHaveBeenCalled();
    expect(verified).not.toHaveBeenCalled();
  });

  it.each(['TOTP_CHALLENGE_EXPIRED', 'TOO_MANY_LOGIN_ATTEMPTS', 'ACCOUNT_DISABLED'])(
    'goes back to the password after %s',
    async (code) => {
      completeTotpLogin.mockRejectedValue(new ApiError(code, 401));
      step.code.setValue('123456');

      await step.handleCode();

      expect(showError).toHaveBeenCalled();
      expect(cancelTotpLogin).toHaveBeenCalled();
      expect(cancelled).toHaveBeenCalled();
    },
  );

  it('goes back when asked', () => {
    step.handleCancel();

    expect(cancelTotpLogin).toHaveBeenCalled();
    expect(cancelled).toHaveBeenCalled();
  });
});
