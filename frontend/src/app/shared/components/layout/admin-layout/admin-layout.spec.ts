import { Component, signal, TemplateRef, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NavController, provideIonicAngular } from '@ionic/angular';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { AdminIncidentsService } from '../../../../core/services/admin/admin-incidents.service';
import { AuthService } from '../../../../core/services/auth/auth.service';
import { AppContextService } from '../../../../core/services/ui/app-context.service';
import { ContextSwitchService } from '../../../../core/services/ui/context-switch.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { HeadingContentService } from '../../../../core/services/ui/heading-content.service';
import { ThemeService } from '../../../../core/services/ui/theme.service';
import { ADMIN_SECTIONS } from '../../../../features/admin/admin-sections';
import { AdminLayout } from './admin-layout';

// Una sección cualquiera: aquí solo cuenta el marco del panel
@Component({ selector: 'app-section-stub', template: '' })
class SectionStub {}

// La franja que una sección pone en la cabecera
@Component({
  selector: 'app-heading-stub',
  template: '<ng-template #heading><h1>Usuarios</h1></ng-template>',
})
class HeadingStub {
  readonly heading = viewChild.required<TemplateRef<unknown>>('heading');
}

describe('AdminLayout', () => {
  let fixture: ComponentFixture<AdminLayout>;
  const openCount = signal(0);
  const refreshOpenCount = vi.fn().mockResolvedValue(undefined);
  const logout = vi.fn().mockResolvedValue(undefined);
  const remember = vi.fn().mockResolvedValue(undefined);
  const currentUser = signal<{ email: string; profiles: string[] } | null>({
    email: 'admin@ual.es',
    profiles: ['admin'],
  });

  beforeEach(() => {
    openCount.set(0);
    refreshOpenCount.mockClear();
    logout.mockClear();
    remember.mockClear();
    currentUser.set({ email: 'admin@ual.es', profiles: ['admin'] });
    TestBed.configureTestingModule({
      imports: [AdminLayout],
      providers: [
        // La confirmación de cerrar sesión usa translate(): sin Transloco, el
        // test solo pasaba si otro spec lo había creado antes
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([
          {
            path: 'admin',
            component: AdminLayout,
            children: ADMIN_SECTIONS.flatMap((section) =>
              (section.tabs?.map((tab) => tab.path) ?? [section.path]).map((path) => ({
                path,
                component: SectionStub,
              })),
            ),
          },
        ]),
        {
          provide: AuthService,
          useValue: { currentUser, logout },
        },
        { provide: AdminIncidentsService, useValue: { openCount, refreshOpenCount } },
        { provide: AppContextService, useValue: { remember } },
      ],
    });
    fixture = TestBed.createComponent(AdminLayout);
    fixture.detectChanges();
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function links(): HTMLAnchorElement[] {
    return Array.from(element().querySelectorAll('.admin-desktop-header .admin-nav__link'));
  }

  function mobileLinks(): HTMLAnchorElement[] {
    return Array.from(element().querySelectorAll('.admin-mobile-nav .admin-nav__link'));
  }

  it('shows the title strip of the section inside the header while it is set', () => {
    const stub = TestBed.createComponent(HeadingStub);
    stub.detectChanges();
    const heading = TestBed.inject(HeadingContentService);
    expect(element().querySelector('.admin-heading')).toBeNull();

    heading.show(stub.componentInstance.heading());
    fixture.detectChanges();
    expect(element().querySelector('ion-header .admin-heading h1')?.textContent).toBe('Usuarios');

    // Con el menú del móvil abierto, la franja se esconde para no quedar encima
    element().querySelector<HTMLButtonElement>('.admin-mobile-header__menu-button')?.click();
    fixture.detectChanges();
    expect(element().querySelector('.admin-heading')?.classList).toContain('ion-hide-md-down');

    heading.clear();
    fixture.detectChanges();
    expect(element().querySelector('.admin-heading')).toBeNull();
  });

  it('puts the header inside the content on desktop, so it is one scroll', () => {
    expect(element().querySelector('ion-content ion-header')).toBeNull();
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const desktop = TestBed.createComponent(AdminLayout);
    desktop.detectChanges();

    const root = desktop.nativeElement as HTMLElement;
    expect(root.querySelector('ion-content > ion-header.admin-header')).not.toBeNull();
    expect(root.querySelectorAll('ion-header')).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('shows back and the title instead of the menu on a detail screen', () => {
    const stub = TestBed.createComponent(HeadingStub);
    stub.detectChanges();
    const goBack = vi.fn();
    TestBed.inject(HeadingContentService).show(stub.componentInstance.heading(), false, {
      title: 'Detalle de usuario',
      goBack,
    });
    fixture.detectChanges();

    expect(element().querySelector('.admin-mobile-header__title')?.textContent).toBe(
      'Detalle de usuario',
    );
    element().querySelector<HTMLButtonElement>('.admin-mobile-header__menu-button')?.click();
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('shows the brand, the admin account and the five sections in order', () => {
    expect(
      element().querySelector('.admin-desktop-header .admin-header__brand')?.textContent,
    ).toContain('Carpooling UAL · Admin');
    expect(element().querySelector('.admin-header__email')?.textContent).toContain('admin@ual.es');
    expect(element().querySelector('.admin-header__logout')?.textContent).toContain(
      'Cerrar sesión',
    );
    expect(links().map((link) => link.textContent?.trim())).toEqual([
      'Gemelo digital',
      'Usuarios',
      'Viajes',
      'Incidencias',
      'Configuración',
    ]);
  });

  it('marks the section of the open screen, also from one of its tabs', async () => {
    const router = TestBed.inject(Router);
    // Solo la cabecera de este marco: la ruta de prueba pinta otro dentro
    const current = (): string[] =>
      Array.from(
        element().querySelector('.admin-desktop-header')?.querySelectorAll('.admin-nav__link') ??
          [],
      )
        .filter((link) => link.getAttribute('aria-current') === 'page')
        .map((link) => link.textContent?.trim() ?? '');

    await router.navigateByUrl('/admin/simulation');
    fixture.detectChanges();
    expect(current()).toEqual(['Gemelo digital']);

    await router.navigateByUrl('/admin/digital-twin/calibration');
    fixture.detectChanges();
    expect(current()).toEqual(['Gemelo digital']);

    await router.navigateByUrl('/admin/catalogs?catalog=faqs');
    fixture.detectChanges();
    expect(current()).toEqual(['Configuración']);
    expect(links()[4].classList).toContain('admin-nav__link--active');
    expect(links()[0].classList).not.toContain('admin-nav__link--active');
  });

  it('shows the mobile drawer with five links and account actions, without repeating the brand', () => {
    element().querySelector<HTMLButtonElement>('.admin-mobile-header__menu-button')?.click();
    fixture.detectChanges();
    expect(
      element().querySelector('.admin-mobile-header .admin-header__brand')?.textContent,
    ).toContain('Carpooling UAL');
    // El nombre ya está en la cabecera, encima del menú
    expect(element().querySelector('.admin-mobile-menu')?.textContent).not.toContain(
      'Carpooling UAL',
    );
    expect(element().querySelector('.admin-mobile-menu__email')?.textContent).toContain(
      'admin@ual.es',
    );
    expect(mobileLinks()).toHaveLength(5);
    expect(element().querySelector('.admin-mobile-header__logout')).toBeNull();
    expect(element().querySelector('.admin-mobile-menu__footer')?.textContent).toContain(
      'Cerrar sesión',
    );
  });

  it('shows the open incidents only when there are some', () => {
    expect(element().querySelector('.admin-nav__badge')).toBeNull();

    openCount.set(2);
    fixture.detectChanges();

    const badge = element().querySelector('.admin-nav__badge');
    expect(badge?.closest('a')?.textContent).toContain('Incidencias');
    expect(badge?.textContent?.replace(/\s+/g, ' ').trim()).toBe('2 abiertas');
  });

  it('refreshes the open incidents on entering and on every navigation', async () => {
    expect(refreshOpenCount).toHaveBeenCalledTimes(1);

    await TestBed.inject(Router).navigateByUrl('/admin/users');

    expect(refreshOpenCount).toHaveBeenCalledTimes(2);
  });

  it('does not ask for the open incidents once the session is closed', async () => {
    refreshOpenCount.mockClear();
    currentUser.set(null);

    await TestBed.inject(Router).navigateByUrl('/admin/users');

    expect(refreshOpenCount).not.toHaveBeenCalled();
  });

  it('remembers the panel as the last part used', () => {
    expect(remember).toHaveBeenCalledWith('admin');
  });

  // Cambiar a la versión de usuario solo si también tiene perfil de viaje
  it('offers the user version only to admins who also travel and goes there', async () => {
    element().querySelector<HTMLButtonElement>('.admin-mobile-header__menu-button')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['canUseApp']()).toBe(false);
    expect(element().querySelector('.admin-mobile-menu__footer')?.textContent).not.toContain(
      'Modo usuario',
    );
    expect(element().querySelector('.admin-header__account')?.textContent).not.toContain(
      'Modo usuario',
    );

    currentUser.set({ email: 'admin@ual.es', profiles: ['passenger', 'admin'] });
    fixture.detectChanges();
    expect(fixture.componentInstance['canUseApp']()).toBe(true);
    expect(element().querySelector('.admin-mobile-menu__footer')?.textContent).toContain(
      'Modo usuario',
    );
    expect(element().querySelector('.admin-header__account')?.textContent).toContain(
      'Modo usuario',
    );

    const switchTo = vi
      .spyOn(TestBed.inject(ContextSwitchService), 'switchTo')
      .mockResolvedValue(undefined);
    await fixture.componentInstance.handleGoToApp();
    expect(switchTo).toHaveBeenCalledWith('app');
  });

  it('switches the theme from the header, before the email, and from the mobile menu', () => {
    const theme = TestBed.inject(ThemeService);
    const toggle = vi.spyOn(theme, 'toggle').mockResolvedValue();
    const toggleButton = element().querySelector<HTMLButtonElement>('.admin-header__theme');

    expect(toggleButton?.nextElementSibling?.classList).toContain('admin-header__email');
    theme.isDark.set(false);
    fixture.detectChanges();
    expect(toggleButton?.getAttribute('aria-label')).toBe('Modo oscuro');
    toggleButton?.click();
    expect(toggle).toHaveBeenCalledTimes(1);

    theme.isDark.set(true);
    element().querySelector<HTMLButtonElement>('.admin-mobile-header__menu-button')?.click();
    fixture.detectChanges();
    expect(toggleButton?.getAttribute('aria-label')).toBe('Modo claro');
    const mobileToggle = element().querySelector<HTMLButtonElement>('.admin-mobile-menu__action');
    expect(mobileToggle?.textContent).toContain('Modo claro');
    mobileToggle?.click();
    expect(toggle).toHaveBeenCalledTimes(2);
  });

  it('logs out after confirming it and goes back to the welcome screen', async () => {
    const navigateRoot = vi
      .spyOn(TestBed.inject(NavController), 'navigateRoot')
      .mockResolvedValue(true);
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValueOnce(false);

    await fixture.componentInstance.handleLogout();
    expect(logout).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(true);
    await fixture.componentInstance.handleLogout();

    expect(logout).toHaveBeenCalled();
    expect(navigateRoot).toHaveBeenCalledWith('/auth/welcome');
  });
});
