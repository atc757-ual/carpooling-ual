import { provideAppTransloco } from './core/i18n/testing-transloco';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { CanActivateFn, provideRouter, Route, Router, UrlTree } from '@angular/router';
import { routes } from './app.routes';
import { AuthService } from './core/services/auth/auth.service';
import { LegalDocumentsService } from './core/services/users/legal-documents.service';
import { ApiError, NETWORK_ERROR } from './core/models/api-error.model';

function collectLazyLoaders(routeList: readonly Route[]): (() => unknown)[] {
  const loaders: (() => unknown)[] = [];
  for (const route of routeList) {
    if (route.loadComponent) {
      loaders.push(route.loadComponent);
    }
    if (route.children) {
      loaders.push(...collectLazyLoaders(route.children));
    }
  }
  return loaders;
}

describe('application routes', () => {
  // Siempre Inicio (el próximo viaje o, sin viajes, Buscar y Publicar), con
  // el título que se desplaza con el contenido en el móvil
  it('opens Inicio, whatever the profiles of the user', () => {
    const tabsRoute = routes.find(({ path }) => path === 'tabs');
    const children = tabsRoute?.children ?? [];

    expect(children.find(({ path }) => path === '')?.redirectTo).toBe('/tabs/live');
    const live = children.find(({ path }) => path === 'live');
    expect(live?.loadComponent).toBeTypeOf('function');
    expect(live?.data?.['heading']).toMatchObject({
      title: 'routes.live.title',
      scrollsWithContent: true,
    });
  });

  it('opens the admin panel on the trips and has one route per screen', () => {
    const adminRoute = routes.find(({ path }) => path === 'admin');
    const [entry, ...sections] = adminRoute?.children ?? [];

    expect(entry.redirectTo).toBe('trips');
    // Una por pantalla (las pestañas también: la Calibración del gemelo), y
    // Usuarios, Incidencias, Viajes, las ejecuciones de Simulación y los días
    // simulados con su detalle
    expect(sections.map(({ path }) => path).sort()).toEqual(
      [
        'simulation',
        'simulation/daily',
        'simulation/daily/:date',
        'simulation/runs/:id',
        'digital-twin',
        'digital-twin/calibration',
        'digital-twin/diagram',
        'digital-twin/suggestions',
        'users',
        'users/:id',
        'incidents',
        'incidents/:id',
        'trips',
        'trips/:id',
        'catalogs',
        'settings',
        'security',
      ].sort(),
    );
  });

  it('allows access to account-created only when logged in', () => {
    const accountCreatedRoute = routes.find(({ path }) => path === 'account-created');
    const guard = accountCreatedRoute?.canActivate?.[0] as CanActivateFn;
    const runGuard = (isLoggedIn: boolean): unknown => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideAppTransloco(),
          provideRouter([]),
          { provide: AuthService, useValue: { isLoggedIn: () => isLoggedIn } },
        ],
      });
      return TestBed.runInInjectionContext(() => guard({} as never, {} as never));
    };

    expect(runGuard(true)).toBe(true);
    expect((runGuard(false) as UrlTree).toString()).toBe('/auth/welcome');
  });

  it('allows access to legal-update only when logged in with pending documents', async () => {
    const legalRoute = routes.find(({ path }) => path === 'legal-update');
    const guard = legalRoute?.canActivate?.[0] as CanActivateFn;
    const runGuard = async (
      isLoggedIn: boolean,
      pending: unknown[] = [],
      throws = false,
    ): Promise<unknown> => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideAppTransloco(),
          provideRouter([]),
          { provide: AuthService, useValue: { isLoggedIn: () => isLoggedIn } },
          {
            provide: LegalDocumentsService,
            useValue: {
              pending: throws
                ? vi.fn().mockRejectedValue(new ApiError(NETWORK_ERROR, 0))
                : vi.fn().mockResolvedValue(pending),
            },
          },
        ],
      });
      return TestBed.runInInjectionContext(() => guard({} as never, {} as never));
    };

    // Not logged in -> redirect to /auth/welcome
    const notLoggedIn = await runGuard(false);
    expect((notLoggedIn as UrlTree).toString()).toBe('/auth/welcome');

    // Logged in with pending docs -> true
    expect(await runGuard(true, [{ type: 'terms', version: '1.1' }])).toBe(true);

    // Logged in with no pending docs -> redirect to /tabs
    const noPending = await runGuard(true, []);
    expect((noPending as UrlTree).toString()).toBe('/tabs');

    // Error -> stays, the page offers a retry
    expect(await runGuard(true, [], true)).toBe(true);
  });

  // Ayuda es su propia sección (como Notificaciones), no una pantalla de Mi
  // perfil: al ir entre las dos se cambia de sección, sin deslizarse
  it('has Help as its own section, with its questions under it', () => {
    const children = routes.find(({ path }) => path === 'tabs')?.children ?? [];

    expect(children.find(({ path }) => path === 'help')?.data?.['heading']).toMatchObject({
      title: 'routes.help.title',
      isHeadingFixed: true,
    });
    expect(children.find(({ path }) => path === 'help/:id')?.data?.['heading']).toMatchObject({
      backHref: '/tabs/help',
      breadcrumbs: [{ label: 'routes.crumbs.help', href: '/tabs/help' }],
    });
  });

  it('takes the old links of Help (sent emails, saved notices) to the new one', async () => {
    @Component({ template: '' })
    class BlankPage {}
    const redirects = (routes.find(({ path }) => path === 'tabs')?.children ?? []).filter(
      ({ path }) => path?.startsWith('profile/help'),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'tabs',
            children: [
              ...redirects,
              { path: 'help', component: BlankPage },
              { path: 'help/:id', component: BlankPage },
            ],
          },
        ]),
      ],
    });
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/tabs/profile/help?incident=i7');
    expect(router.url).toBe('/tabs/help?incident=i7');
    await router.navigateByUrl('/tabs/profile/help/f1');
    expect(router.url).toBe('/tabs/help/f1');
  });

  it('registers the profile subpages for preferences and settings', () => {
    const tabsRoute = routes.find(({ path }) => path === 'tabs');
    const prefsRoute = tabsRoute?.children?.find(({ path }) => path === 'profile/preferences');
    const settingsRoute = tabsRoute?.children?.find(({ path }) => path === 'profile/settings');

    expect(prefsRoute).toBeDefined();
    expect(settingsRoute).toBeDefined();
  });

  it('resolves all lazy loadComponent callbacks across app and admin routes', async () => {
    const loaders = collectLazyLoaders(routes);
    expect(loaders.length).toBeGreaterThan(25);
    const loaded = await Promise.all(loaders.map((load) => load()));
    for (const component of loaded) {
      expect(component).toBeDefined();
    }
  }, 30_000);
});
