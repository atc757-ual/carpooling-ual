import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { renderHeadingContent } from '../../../core/services/ui/heading-content.testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { AdminUserDetail } from '../../../core/models/admin-user.model';
import { ApiError } from '../../../core/models/api-error.model';
import { AdminUsersService } from '../../../core/services/admin/admin-users.service';
import { HeadingContentService } from '../../../core/services/ui/heading-content.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { signal } from '@angular/core';
import { AuthService } from '../../../core/services/auth/auth.service';
import { AdminUserDetailPage } from './admin-user-detail.page';
import { canResetTotp, profileRows, Viewer } from './admin-user-profiles';

const PRINCIPAL: Viewer = { id: 'admin-1', isPrincipalAdmin: true };
const OTHER_ADMIN: Viewer = { id: 'admin-2', isPrincipalAdmin: false };

const DETAIL: AdminUserDetail = {
  id: 'u1',
  href: '/api/users/u1',
  name: 'Lucía Cortés',
  email: 'lcc123@inlumine.ual.es',
  profiles: [
    { profile: 'driver', isActive: true },
    { profile: 'passenger', isActive: false },
  ],
  isPrincipalAdmin: false,
  statuses: ['suspended'],
  tripCount: 3,
  openIncidents: 0,
  suspensions: { driver: '2026-11-09T10:00:00.000Z', passenger: null },
  createdAt: '2026-10-01T10:00:00.000Z',
  phone: '+34600123456',
  isPhoneVerified: true,
  avatarKey: null,
  ratings: { driver: { average: 4.5, count: 4 }, passenger: null },
  vehicles: [],
  trips: [],
  requests: [],
  incidents: [],
  lateCancellations: [
    {
      tripId: 't1',
      role: 'driver',
      cancelledAt: '2026-11-01T08:00:00.000Z',
      waivedAt: null,
    },
  ],
  consents: null,
  isTotpEnabled: false,
};

describe('AdminUserDetailPage', () => {
  let fixture: ComponentFixture<AdminUserDetailPage>;
  const get = vi.fn();
  const setProfileActive = vi.fn().mockResolvedValue(undefined);
  const liftSuspension = vi.fn().mockResolvedValue(undefined);
  const setAccountAccess = vi.fn().mockResolvedValue(undefined);
  const resetTotp = vi.fn().mockResolvedValue(undefined);
  const currentUser = signal<Viewer | null>(null);
  const showSuccess = vi.fn().mockResolvedValue(undefined);
  const create = vi.fn();

  // El modal «confirma» ejecutando la acción con un motivo
  function confirmingModal(): void {
    create.mockImplementation(({ componentProps }) =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onDidDismiss: async () => {
          await componentProps.action('Checked with the user');
          return { role: 'confirm' };
        },
      }),
    );
  }

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminUserDetailPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        {
          provide: AdminUsersService,
          useValue: { get, setProfileActive, liftSuspension, setAccountAccess, resetTotp },
        },
        { provide: AuthService, useValue: { currentUser } },
        { provide: ToastService, useValue: { showSuccess } },
        { provide: ModalController, useValue: { create } },
      ],
    });
    fixture = TestBed.createComponent(AdminUserDetailPage);
    fixture.componentRef.setInput('id', 'u1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    currentUser.set(PRINCIPAL);
    get.mockResolvedValue(DETAIL);
  });

  it('shows the account, the suspension and the late cancellations', async () => {
    const root = await render();

    const heading = renderHeadingContent();
    expect(heading.querySelector('h1')?.textContent).toContain('Lucía Cortés');
    expect(heading.textContent).toContain('(verificado)');
    expect(root.textContent).toContain('Suspendido como conductor hasta el 9 nov 2026');
    expect(root.textContent).toContain('como conductor');
    expect(root.textContent).toContain('La cuenta está eliminada.');
  });

  it('changes a profile with the reason and reloads', async () => {
    await render();
    confirmingModal();

    await fixture.componentInstance.handleProfile(profileRows(DETAIL, PRINCIPAL)[0]);

    expect(setProfileActive).toHaveBeenCalledWith('u1', {
      profile: 'driver',
      isActive: false,
      reason: 'Checked with the user',
    });
    expect(showSuccess).toHaveBeenCalledWith('Perfil de conductor inhabilitado.');
    await fixture.whenStable();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('warns when the change leaves the account without active profiles', async () => {
    await render();
    confirmingModal();
    const [driver, passenger] = profileRows(DETAIL, PRINCIPAL);

    await fixture.componentInstance.handleProfile(driver);
    expect(create.mock.lastCall?.[0].componentProps.message).toContain('ningún perfil activo');

    await fixture.componentInstance.handleProfile(passenger);
    expect(create.mock.lastCall?.[0].componentProps.message).not.toContain('ningún perfil activo');
  });

  it('disables and enables the account with the reason', async () => {
    const root = await render();
    confirmingModal();
    expect(root.textContent).toContain('Inhabilitar cuenta');

    await fixture.componentInstance.handleAccess(false);
    expect(setAccountAccess).toHaveBeenCalledWith('u1', {
      isDisabled: true,
      reason: 'Checked with the user',
    });
    expect(showSuccess).toHaveBeenCalledWith('Cuenta inhabilitada.');

    await fixture.componentInstance.handleAccess(true);
    expect(setAccountAccess).toHaveBeenLastCalledWith('u1', {
      isDisabled: false,
      reason: 'Checked with the user',
    });
    expect(showSuccess).toHaveBeenLastCalledWith('Cuenta rehabilitada.');
  });

  it('offers enabling a disabled account', async () => {
    get.mockResolvedValue({ ...DETAIL, statuses: ['disabled'] });
    const root = await render();
    expect(root.textContent).toContain('Rehabilitar cuenta');
    expect(fixture.componentInstance.access()?.isDisabled).toBe(true);
  });

  it('hides the account access for the own and for a deleted account', async () => {
    currentUser.set({ id: 'u1' });
    const own = await render();
    expect(own.textContent).not.toContain('Acceso a la cuenta');
    expect(own.textContent).toContain('Tu cuenta');

    TestBed.resetTestingModule();
    currentUser.set(PRINCIPAL);
    get.mockResolvedValue({ ...DETAIL, statuses: ['deleted'] });
    const deleted = await render();
    expect(deleted.textContent).not.toContain('Acceso a la cuenta');
  });

  describe('another administrator', () => {
    const ADMIN = { ...DETAIL, profiles: [{ profile: 'admin' as const, isActive: true }] };

    it('offers everything to the principal', async () => {
      get.mockResolvedValue(ADMIN);
      const root = await render();

      expect(root.querySelectorAll('.detail__profiles ion-button')).toHaveLength(3);
      expect(root.textContent).toContain('Inhabilitar cuenta');
      expect(root.textContent).not.toContain('Solo el administrador principal');
    });

    it('offers nothing to the others and says why', async () => {
      currentUser.set(OTHER_ADMIN);
      get.mockResolvedValue(ADMIN);
      const root = await render();

      expect(root.querySelectorAll('.detail__profiles ion-button')).toHaveLength(0);
      expect(root.textContent).not.toContain('Acceso a la cuenta');
      expect(root.textContent).toContain('Solo el administrador principal puede cambiar');
    });

    it('lets the principal reset the two-factor authentication, with the reason', async () => {
      get.mockResolvedValue({ ...ADMIN, isTotpEnabled: true });
      const root = await render();
      confirmingModal();
      expect(root.textContent).toContain('Restablecer doble factor');

      await fixture.componentInstance.handleResetTotp();

      expect(create.mock.lastCall?.[0].componentProps.message).toContain('Confirma antes');
      expect(resetTotp).toHaveBeenCalledWith('u1', 'Checked with the user');
      expect(showSuccess).toHaveBeenCalledWith(
        'Doble factor restablecido. Le hemos avisado por correo.',
      );
      await fixture.whenStable();
      expect(get).toHaveBeenCalledTimes(2);
    });

    it('does not offer the reset to the others, for the own account or when it is off', () => {
      const enabled = { ...ADMIN, isTotpEnabled: true };
      expect(canResetTotp(enabled, PRINCIPAL)).toBe(true);
      expect(canResetTotp(enabled, OTHER_ADMIN)).toBe(false);
      expect(canResetTotp(enabled, null)).toBe(false);
      expect(canResetTotp({ ...enabled, id: 'admin-1' }, PRINCIPAL)).toBe(false);
      expect(canResetTotp(ADMIN, PRINCIPAL)).toBe(false);
    });

    it('labels the principal', async () => {
      currentUser.set(OTHER_ADMIN);
      get.mockResolvedValue({ ...ADMIN, isPrincipalAdmin: true });
      const root = await render();

      expect(renderHeadingContent().querySelector('.detail__chips')?.textContent).toContain(
        'Principal',
      );
      expect(root.textContent).toContain('Es el administrador principal');
    });
  });

  it('asks the layout for the back button and the title on mobile', async () => {
    await render();
    const bar = TestBed.inject(HeadingContentService).mobileBar();
    expect(bar?.title).toBe('Detalle de usuario');
  });

  it('goes back from the breadcrumb without following its link', async () => {
    await render();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const click = new MouseEvent('click', { cancelable: true });

    await fixture.componentInstance.handleBack(click);

    expect(click.defaultPrevented).toBe(true);
  });

  it('lifts a suspension with the reason', async () => {
    await render();
    confirmingModal();

    await fixture.componentInstance.handleLiftSuspension('driver');

    expect(liftSuspension).toHaveBeenCalledWith('u1', {
      role: 'driver',
      reason: 'Checked with the user',
    });
    expect(showSuccess).toHaveBeenCalledWith('Suspensión levantada.');
  });

  it('does nothing when the confirmation is cancelled', async () => {
    await render();
    create.mockResolvedValue({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve({ role: 'cancel' }),
    });

    await fixture.componentInstance.handleLiftSuspension('driver');

    expect(liftSuspension).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('tells an unknown user apart from other errors', async () => {
    get.mockRejectedValue(new ApiError('USER_NOT_FOUND', 404));
    const root = await render();
    expect(root.textContent).toContain('No encontramos este usuario.');

    TestBed.resetTestingModule();
    get.mockRejectedValue(new ApiError('INTERNAL_ERROR', 500));
    const failing = await render();
    expect(failing.textContent).toContain('No hemos podido cargar el usuario.');
  });

  it('goes back to the list when it was opened directly', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    await fixture.componentInstance.handleBack();

    expect(navigate).toHaveBeenCalledWith('/admin/users');
  });
});
