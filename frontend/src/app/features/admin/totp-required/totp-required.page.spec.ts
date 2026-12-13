import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NavController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideTranslocoTestingSupport } from '../../../core/i18n/testing-transloco';
import { ApiError } from '../../../core/models/api-error.model';
import { Profile } from '../../../core/models/user.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { TotpService } from '../../../core/services/auth/totp.service';
import { ConfirmService } from '../../../core/services/ui/confirm.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { TotpRequiredPage } from './totp-required.page';

describe('TotpRequiredPage', () => {
  let fixture: ComponentFixture<TotpRequiredPage>;
  let page: TotpRequiredPage;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;
  let profiles: Profile[];
  const auth = {
    refreshAccessToken: vi.fn(),
    logout: vi.fn(),
    hasProfile: (profile: Profile) => profiles.includes(profile),
  };
  const ask = vi.fn();
  const navigateRoot = vi.fn();
  const showError = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    profiles = ['admin'];
    TestBed.configureTestingModule({
      imports: [TotpRequiredPage],
      providers: [
        provideIonicAngular(),
        provideRouter([]),
        provideTranslocoTestingSupport(),
        { provide: AuthService, useValue: auth },
        { provide: ConfirmService, useValue: { ask } },
        { provide: NavController, useValue: { navigateRoot } },
        { provide: ToastService, useValue: { showError } },
        {
          provide: TotpService,
          useValue: {
            start: () => Promise.resolve({ secret: 'ABCD', otpauthUri: 'otpauth://totp/x' }),
          },
        },
      ],
    });
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  async function open(): Promise<HTMLElement> {
    fixture = TestBed.createComponent(TotpRequiredPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('cannot be cancelled: an administrator can only set it up or log out', async () => {
    const element = await open();

    expect(element.textContent).not.toContain('Cancelar');
    expect(element.textContent).not.toContain('Seguir en la app');
    expect(element.textContent).toContain('Cerrar sesión');
  });

  it('lets an administrator who also travels go on in the app', async () => {
    profiles = ['admin', 'passenger'];
    const element = await open();
    expect(element.textContent).toContain('Seguir en la app sin el panel');

    await page.handleGoToApp();

    expect(navigateRoot).toHaveBeenCalledWith('/tabs');
  });

  it('renews the session and goes on to the page they wanted', async () => {
    await open();
    await page.handleFinished();
    expect(auth.refreshAccessToken).toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/admin', { replaceUrl: true });

    fixture.componentRef.setInput('returnUrl', '/admin/users');
    await page.handleFinished();
    expect(navigateByUrl).toHaveBeenLastCalledWith('/admin/users', { replaceUrl: true });
  });

  it('stays on the page if the session cannot be renewed', async () => {
    auth.refreshAccessToken.mockRejectedValue(new ApiError('INTERNAL_ERROR', 500));
    await open();

    await page.handleFinished();

    expect(showError).toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('logs out only after confirming it', async () => {
    await open();
    ask.mockResolvedValueOnce(false);
    await page.handleLogout();
    expect(auth.logout).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(true);
    await page.handleLogout();
    expect(auth.logout).toHaveBeenCalled();
    expect(navigateRoot).toHaveBeenCalledWith('/auth/welcome');
  });
});
