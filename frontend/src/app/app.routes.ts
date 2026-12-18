import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { accessRevokedGuard, accessRevokedOnlyGuard } from './core/guards/access-revoked.guard';
import { appAreaGuard } from './core/guards/app-area.guard';
import { authGuard } from './core/guards/auth.guard';
import { legalAcceptanceGuard } from './core/guards/legal-acceptance.guard';
import { guestGuard } from './core/guards/guest.guard';
import { profileGuard } from './core/guards/profile.guard';
import { totpSetupGuard, totpSetupOnlyGuard } from './core/guards/totp-setup.guard';
import { HOME_PATH, LIVE_PATH, WELCOME_PATH } from './core/guards/redirect-paths';
import { AuthService } from './core/services/auth/auth.service';
import { LegalDocumentsService } from './core/services/users/legal-documents.service';
import { ADMIN_ROUTES } from './features/admin/admin.routes';
import { TabHeading } from './core/models/tab-heading.model';
import { rethrowUnlessApiError } from './core/models/api-error.model';

// La pantalla del final del registro la abre la verificación del correo, que ya
// ha iniciado la sesión. Sin sesión (una URL escrita a mano) no hay nada que
// celebrar: a la bienvenida
const sessionOnly: CanActivateFn = () =>
  inject(AuthService).isLoggedIn() || inject(Router).createUrlTree([WELCOME_PATH]);

// Documentos actualizados: solo si hay sesión y documentos pendientes por
// aceptar. Si no se puede comprobar, entra: la pantalla ofrece reintentar
const pendingLegalOnly: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isLoggedIn()) {
    return router.createUrlTree([WELCOME_PATH]);
  }
  try {
    const pending = await inject(LegalDocumentsService).pending();
    return pending.length > 0 ? true : router.createUrlTree([HOME_PATH]);
  } catch (error) {
    rethrowUnlessApiError(error);
    return true;
  }
};

// Rutas de la aplicación. Cada pantalla se carga bajo demanda
// (loadComponent) desde features/<área>/, con sus guards
export const routes: Routes = [
  {
    // Pantallas sin sesión
    path: 'auth',
    canActivate: [guestGuard],
    children: [
      { path: '', redirectTo: 'welcome', pathMatch: 'full' },
      {
        path: 'welcome',
        title: 'routes.pageTitles.welcome',
        loadComponent: () =>
          import('./features/auth/welcome/welcome.page').then((m) => m.WelcomePage),
      },
      {
        path: 'login',
        title: 'routes.pageTitles.login',
        loadComponent: () => import('./features/auth/login/login.page').then((m) => m.LoginPage),
      },
      {
        path: 'verify',
        title: 'routes.pageTitles.verify',
        loadComponent: () => import('./features/auth/verify/verify.page').then((m) => m.VerifyPage),
      },
      {
        path: 'register',
        title: 'routes.pageTitles.register',
        loadComponent: () =>
          import('./features/auth/register/register.page').then((m) => m.RegisterPage),
      },
      // Recuperar la contraseña: correo → código → contraseña nueva
      {
        path: 'forgot-password',
        title: 'routes.pageTitles.forgotPassword',
        loadComponent: () =>
          import('./features/auth/forgot-password/forgot-password.page').then(
            (m) => m.ForgotPasswordPage,
          ),
      },
      {
        path: 'reset-code',
        title: 'routes.pageTitles.resetCode',
        loadComponent: () =>
          import('./features/auth/reset-code/reset-code.page').then((m) => m.ResetCodePage),
      },
      {
        path: 'new-password',
        title: 'routes.pageTitles.newPassword',
        loadComponent: () =>
          import('./features/auth/new-password/new-password.page').then((m) => m.NewPasswordPage),
      },
    ],
  },
  {
    // Área con sesión: cinco destinos fijos (Buscar, Publicar, Mis viajes,
    // Mensajes y Perfil; sin sesión, authGuard lleva a la bienvenida o al
    // login). Notificaciones se abre con la campana de la cabecera
    path: 'tabs',
    canActivate: [authGuard, accessRevokedGuard, legalAcceptanceGuard, appAreaGuard],
    loadComponent: () => import('./features/tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      {
        // Al entrar en la app, En curso: el viaje de ahora, el próximo o, sin
        // viajes, Buscar y Publicar
        path: '',
        pathMatch: 'full',
        redirectTo: LIVE_PATH,
      },
      {
        path: 'live',
        loadComponent: () =>
          import('./features/tabs/live-tab/live-tab.page').then((m) => m.LiveTabPage),
        data: {
          heading: {
            // Como Buscar: en el móvil, el título se desplaza con el contenido
            title: 'routes.live.title',
            subtitle: 'routes.live.subtitle',
            scrollsWithContent: true,
          } satisfies TabHeading,
        },
      },
      {
        path: 'search',
        canActivate: [profileGuard('passenger')],
        loadComponent: () =>
          import('./features/matching/trip-search/trip-search.page').then((m) => m.TripSearchPage),
        data: {
          heading: {
            // Lo que se ve en la franja fija (escritorio) y en la tarjeta (móvil)
            title: 'routes.search.title',
            subtitle: 'routes.search.subtitle',
            scrollsWithContent: true,
          } satisfies TabHeading,
        },
      },
      {
        // Tu búsqueda: los viajes que encajan con la búsqueda hecha en Buscar.
        // La flecha (y «Editar búsqueda») vuelven al formulario relleno
        path: 'search/results',
        canActivate: [profileGuard('passenger')],
        loadComponent: () =>
          import('./features/matching/search-results/search-results.page').then(
            (m) => m.SearchResultsPage,
          ),
        data: {
          heading: {
            title: 'routes.searchResults.title',
            subtitle: 'routes.searchResults.subtitle',
            backHref: '/tabs/search',
            breadcrumbs: [{ label: 'routes.crumbs.searchTrip', href: '/tabs/search' }],
          } satisfies TabHeading,
        },
      },
      {
        // Detalle de un viaje de los resultados. La flecha vuelve a Tu
        // búsqueda, con los mismos resultados
        path: 'search/trips/:id',
        canActivate: [profileGuard('passenger')],
        loadComponent: () =>
          import('./features/matching/trip-detail/trip-detail.page').then((m) => m.TripDetailPage),
        data: {
          heading: {
            title: 'routes.tripDetail.title',
            subtitle: 'routes.tripDetail.subtitle',
            backHref: '/tabs/search/results',
            // Sin breadcrumbs aquí: el detalle pone su cabecera con las migas
            // en escritorio y muestra la franja también en el móvil
          } satisfies TabHeading,
        },
      },
      {
        // Para todos: sin coche, la pantalla empieza por registrarlo (el
        // primero activa el perfil de conductor)
        path: 'publish',
        loadComponent: () =>
          import('./features/trips/publish-trip/publish-trip.page').then((m) => m.PublishTripPage),
        data: {
          heading: {
            title: 'routes.publish.title',
            subtitle: 'routes.publish.subtitle',
          } satisfies TabHeading,
        },
      },
      {
        path: 'trips/requests/:id',
        canActivate: [profileGuard('passenger')],
        loadComponent: () =>
          import('./features/trips/passenger-requests/passenger-request-detail.page').then(
            (m) => m.PassengerRequestDetailPage,
          ),
        data: {
          heading: {
            title: 'routes.request.title',
            subtitle: 'routes.request.subtitle',
            backHref: '/tabs/trips',
            // Sin breadcrumbs aquí: el detalle pone su cabecera con las migas
            // en escritorio y muestra la franja también en el móvil
          } satisfies TabHeading,
        },
      },
      {
        path: 'trips/ride/:id',
        canActivate: [profileGuard('passenger')],
        loadComponent: () =>
          import('./features/trips/passenger-live-trip/passenger-live-trip.page').then(
            (m) => m.PassengerLiveTripPage,
          ),
        data: {
          heading: {
            title: 'routes.ride.title',
            subtitle: 'routes.ride.subtitle',
            backHref: '/tabs/trips',
            breadcrumbs: [{ label: 'routes.crumbs.trips', href: '/tabs/trips' }],
          } satisfies TabHeading,
        },
      },
      {
        path: 'trips/published/:id',
        canActivate: [profileGuard('driver')],
        loadComponent: () =>
          import('./features/trips/driver-trip-detail/driver-trip-detail.page').then(
            (m) => m.DriverTripDetailPage,
          ),
        data: {
          heading: {
            title: 'routes.driverTrip.title',
            subtitle: 'routes.driverTrip.subtitle',
            backHref: '/tabs/trips',
            // Sin breadcrumbs aquí: la franja fija se vería solo en escritorio.
            // El detalle pone su propia cabecera (con las migas) en las dos
          } satisfies TabHeading,
        },
      },
      {
        path: 'trips/drive/:id',
        canActivate: [profileGuard('driver')],
        loadComponent: () =>
          import('./features/trips/driver-live-trip/driver-live-trip.page').then(
            (m) => m.DriverLiveTripPage,
          ),
        data: {
          heading: {
            title: 'routes.drive.title',
            subtitle: 'routes.drive.subtitle',
            backHref: '/tabs/trips',
            breadcrumbs: [{ label: 'routes.crumbs.trips', href: '/tabs/trips' }],
          } satisfies TabHeading,
        },
      },
      {
        path: 'trips',
        loadComponent: () =>
          import('./features/trips/my-trips/my-trips.page').then((m) => m.MyTripsPage),
        data: {
          heading: {
            title: 'routes.trips.title',
            subtitle: 'routes.trips.subtitle',
            scrollsWithContent: true,
          } satisfies TabHeading,
        },
      },
      {
        path: 'messages',
        loadComponent: () =>
          import('./features/messages/messages.page').then((m) => m.MessagesPage),
        data: {
          heading: {
            title: 'routes.messages.title',
            subtitle: 'routes.messages.subtitle',
            scrollsWithContent: true,
          } satisfies TabHeading,
        },
      },
      {
        path: 'messages/:tripId',
        loadComponent: () =>
          import('./features/messages/messages.page').then((m) => m.MessagesPage),
        data: {
          heading: {
            title: 'routes.conversation.title',
            subtitle: 'routes.conversation.subtitle',
            backHref: '/tabs/messages',
          } satisfies TabHeading,
        },
      },
      {
        // El chat es directo: la conversación del conductor con un pasajero
        path: 'messages/:tripId/:passengerId',
        loadComponent: () =>
          import('./features/messages/messages.page').then((m) => m.MessagesPage),
        data: {
          heading: {
            title: 'routes.driverConversation.title',
            subtitle: 'routes.driverConversation.subtitle',
            backHref: '/tabs/messages',
          } satisfies TabHeading,
        },
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile.page').then((m) => m.ProfilePage),
        data: {
          heading: {
            title: 'routes.profile.title',
            subtitle: 'routes.profile.subtitle',
          } satisfies TabHeading,
        },
      },
      {
        path: 'profile/preferences',
        loadComponent: () =>
          import('./features/profile/profile-preferences/profile-preferences.page').then(
            (m) => m.ProfilePreferencesPage,
          ),
        data: {
          heading: {
            title: 'routes.profilePreferences.title',
            subtitle: 'routes.profilePreferences.subtitle',
            backHref: '/tabs/profile',
            breadcrumbs: [{ label: 'routes.crumbs.profile', href: '/tabs/profile' }],
          } satisfies TabHeading,
        },
      },
      {
        path: 'profile/settings',
        loadComponent: () =>
          import('./features/profile/profile-settings/profile-settings.page').then(
            (m) => m.ProfileSettingsPage,
          ),
        data: {
          heading: {
            title: 'routes.profileSettings.title',
            subtitle: 'routes.profileSettings.subtitle',
            backHref: '/tabs/profile',
            breadcrumbs: [{ label: 'routes.crumbs.profile', href: '/tabs/profile' }],
          } satisfies TabHeading,
        },
      },
      {
        // Ayuda y soporte, una sección propia (como Notificaciones): desde la
        // cabecera (botón Ayuda), Mi perfil y «¿Tienes más dudas?» de las
        // preguntas rápidas. Al ir entre Mi perfil y Ayuda se cambia de
        // sección, sin el deslizamiento de entrar en una pantalla
        path: 'help',
        loadComponent: () =>
          import('./features/profile/help-center/help-center.page').then((m) => m.HelpCenterPage),
        data: {
          heading: {
            title: 'routes.help.title',
            subtitle: 'routes.help.subtitle',
            isHeadingFixed: true,
          } satisfies TabHeading,
        },
      },
      {
        // Una pregunta de la ayuda, desde su fila en Ayuda y soporte
        path: 'help/:id',
        loadComponent: () =>
          import('./features/profile/help-center/help-faq/help-faq.page').then(
            (m) => m.HelpFaqPage,
          ),
        data: {
          heading: {
            title: 'routes.help.title',
            subtitle: 'routes.help.subtitle',
            backHref: '/tabs/help',
            // Las migas ocultan la franja en el móvil (la flecha y el título
            // van en la cabecera); en escritorio la pantalla pone la suya
            breadcrumbs: [{ label: 'routes.crumbs.help', href: '/tabs/help' }],
          } satisfies TabHeading,
        },
      },
      // Donde estaba Ayuda (dentro de Mi perfil): los enlaces que ya se enviaron
      // (correos de incidencias, avisos guardados) llevan a la nueva, con lo
      // que traigan detrás (?incident=…)
      { path: 'profile/help', redirectTo: 'help', pathMatch: 'full' },
      { path: 'profile/help/:id', redirectTo: 'help/:id' },
      {
        // Con la campana de la cabecera
        path: 'notifications',
        loadComponent: () =>
          import('./features/notifications/notifications.page').then((m) => m.NotificationsPage),
        data: {
          heading: {
            title: 'routes.notifications.title',
            subtitle: 'routes.notifications.subtitle',
            scrollsWithContent: true,
          } satisfies TabHeading,
        },
      },
      {
        // Al pulsar una push con la app cerrada (lo abre el service worker)
        path: 'push-open',
        loadComponent: () =>
          import('./features/notifications/push-open/push-open.page').then((m) => m.PushOpenPage),
      },
    ],
  },
  {
    // Panel de administración (bloque b): solo con el perfil de administrador
    // (sin él, profileGuard lleva al Perfil). Sus secciones, en
    // features/admin/admin.routes.ts
    path: 'admin',
    canActivate: [profileGuard('admin'), legalAcceptanceGuard, totpSetupGuard],
    loadComponent: () =>
      import('./shared/components/layout/admin-layout/admin-layout').then((m) => m.AdminLayout),
    children: ADMIN_ROUTES,
  },
  {
    // Administrador sin el doble factor obligatorio: lo activa antes de entrar
    // en el panel (totpSetupGuard)
    path: 'protect-account',
    title: 'routes.pageTitles.protectAccount',
    canActivate: [profileGuard('admin'), totpSetupOnlyGuard],
    loadComponent: () =>
      import('./features/admin/totp-required/totp-required.page').then((m) => m.TotpRequiredPage),
  },
  {
    // Final del registro: fuera de las dos áreas porque la sesión ya está
    // abierta (no entra en las pantallas de invitado) y no es una pestaña
    path: 'account-created',
    title: 'routes.pageTitles.accountCreated',
    canActivate: [sessionOnly],
    loadComponent: () =>
      import('./features/auth/account-created/account-created.page').then(
        (m) => m.AccountCreatedPage,
      ),
  },
  {
    // Un administrador ha desactivado todos los perfiles de la cuenta
    path: 'account-disabled',
    canActivate: [authGuard, accessRevokedOnlyGuard],
    title: 'routes.pageTitles.accountDisabled',
    loadComponent: () =>
      import('./features/auth/account-disabled/account-disabled.page').then(
        (m) => m.AccountDisabledPage,
      ),
  },
  {
    // Una versión nueva de las condiciones o de la política: se acepta antes
    // de seguir (o se cierra sesión o se elimina la cuenta). Solo si hay pendientes
    path: 'legal-update',
    canActivate: [pendingLegalOnly],
    title: 'routes.pageTitles.legalUpdate',
    loadComponent: () =>
      import('./features/auth/legal-update/legal-update.page').then((m) => m.LegalUpdatePage),
  },
  {
    // El viaje compartido en directo por un pasajero: lo abre, sin cuenta,
    // alguien de su confianza. Sin guards: ni sesión ni documentos legales
    path: 'seguir/:token',
    title: 'sharedTrip.viajeDirecto',
    loadComponent: () =>
      import('./features/trips/shared-trip/shared-trip.page').then((m) => m.SharedTripPage),
  },
  { path: '', redirectTo: 'tabs', pathMatch: 'full' },
  { path: '**', redirectTo: 'tabs' },
];
