import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideTranslocoTestingSupport } from '../../../core/i18n/testing-transloco';
import { ApiError } from '../../../core/models/api-error.model';
import { TotpStatus } from '../../../core/models/totp.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { TotpService } from '../../../core/services/auth/totp.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { AdminSecurityPage, totpStatusText } from './admin-security.page';

const ENABLED: TotpStatus = {
  '@type': 'TotpStatus',
  isEnabled: true,
  isRequired: true,
  enabledAt: '2026-12-12T10:00:00.000Z',
  recoveryCodesLeft: 8,
};
const DISABLED: TotpStatus = {
  ...ENABLED,
  isEnabled: false,
  isRequired: false,
  enabledAt: null,
  recoveryCodesLeft: 0,
};

describe('AdminSecurityPage', () => {
  let fixture: ComponentFixture<AdminSecurityPage>;
  let page: AdminSecurityPage;
  const totp = { getStatus: vi.fn(), disable: vi.fn(), requestEmailCode: vi.fn() };
  const currentUser = signal({ isPrincipalAdmin: false });
  const refreshAccessToken = vi.fn();
  const showSuccess = vi.fn();

  beforeEach(() => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
    vi.resetAllMocks();
    currentUser.set({ isPrincipalAdmin: false });
    TestBed.configureTestingModule({
      imports: [AdminSecurityPage],
      providers: [
        provideIonicAngular(),
        provideRouter([]),
        provideTranslocoTestingSupport(),
        { provide: TotpService, useValue: totp },
        { provide: AuthService, useValue: { refreshAccessToken, currentUser } },
        { provide: ToastService, useValue: { showSuccess } },
      ],
    });
  });

  async function open(status: TotpStatus): Promise<HTMLElement> {
    totp.getStatus.mockResolvedValue(status);
    fixture = TestBed.createComponent(AdminSecurityPage);
    page = fixture.componentInstance;
    return render();
  }

  async function render(): Promise<HTMLElement> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('describes when it was enabled and the recovery codes left', () => {
    expect(totpStatusText(ENABLED)).toMatch(/^Activado el 12 .*2026\. Te quedan 8 códigos/);
    expect(totpStatusText({ ...ENABLED, recoveryCodesLeft: 1 })).toContain('Te queda 1 código');
  });

  it('only offers to change the phone when it is mandatory', async () => {
    const element = await open(ENABLED);

    expect(element.textContent).toContain('Cambiar de móvil');
    expect(element.textContent).not.toContain('Desactivar');
  });

  it('says who resets it without the phone and the codes', async () => {
    const element = await open(ENABLED);
    expect(element.textContent).toContain('pide al administrador principal');

    currentUser.set({ isPrincipalAdmin: true });
    await render();
    expect(element.textContent).toContain('en el servidor');
    expect(element.textContent).not.toContain('pide al administrador principal');
  });

  it('offers to disable it when it is optional', async () => {
    const element = await open({ ...ENABLED, isRequired: false });

    expect(element.textContent).toContain('Desactivar');
  });

  it('sets it up and shows the new status', async () => {
    await open(DISABLED);
    page.view.set('setup');
    const element = await render();
    expect(element.querySelector('app-totp-setup')).not.toBeNull();

    page.handleCancelled();
    expect(page.view()).toBe('status');

    page.handleFinished();
    await render();
    expect(totp.getStatus).toHaveBeenCalledTimes(2);
    expect(showSuccess).toHaveBeenCalledWith('Doble factor activado.');
  });

  it.each(['setup', 'disable', 'status'] as const)(
    'moves the focus to the title when opening «%s»',
    async (view) => {
      await open(ENABLED);

      page.show(view);
      const element = await render();

      expect(document.activeElement).toBe(element.querySelector('.security__title'));
    },
  );

  it('changes the phone: removes the old one and goes to set up the new one', async () => {
    await open(ENABLED);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.openDisable();
    await render();

    await page.handleCode();
    expect(totp.disable).not.toHaveBeenCalled();
    page.code.setValue('123456');
    await page.handleCode();

    expect(totp.disable).toHaveBeenCalledWith({ code: '123456' });
    expect(refreshAccessToken).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/protect-account');
  });

  it('disables it with a recovery code when it is optional', async () => {
    await open({ ...ENABLED, isRequired: false });
    page.openDisable();
    page.toggleRecovery();
    const element = await render();
    expect(element.querySelector('.security__recovery')).not.toBeNull();

    await page.handleRecoveryCode();
    expect(page.recoveryCode.touched).toBe(true);
    page.recoveryCode.setValue(' abcde-fghij ');
    await page.handleRecoveryCode();

    expect(totp.disable).toHaveBeenCalledWith({ recoveryCode: 'abcde-fghij' });
    expect(page.view()).toBe('status');
    expect(refreshAccessToken).not.toHaveBeenCalled();
    expect(showSuccess).toHaveBeenCalledWith('Doble factor desactivado.');
  });

  it('tells a wrong recovery code from a wrong code of the app', async () => {
    totp.disable.mockRejectedValue(new ApiError('INVALID_TOTP_CODE', 400));
    await open(ENABLED);
    page.openDisable();
    await render();

    page.code.setValue('000000');
    await page.handleCode();
    const codeError = page.disableError();
    expect(codeError).not.toBeNull();
    expect(page.code.value).toBe('');

    page.toggleRecovery();
    expect(page.disableError()).toBeNull();
    page.recoveryCode.setValue('AAAAA-AAAAA');
    await page.handleRecoveryCode();
    expect(page.disableError()).toContain('código de recuperación');
    expect(page.disableError()).not.toBe(codeError);
  });

  it('says so when the status does not load', async () => {
    totp.getStatus.mockRejectedValue(new ApiError('INTERNAL_ERROR', 500));
    fixture = TestBed.createComponent(AdminSecurityPage);
    const element = await render();

    expect(element.querySelector('[role=alert]')?.textContent).toContain(
      'No hemos podido cargar tu doble factor.',
    );
  });
});
