import { Routes } from '@angular/router';

const USERS_PATH = 'users';
const INCIDENTS_PATH = 'incidents';
const SIMULATION_PATH = 'simulation';
const DIGITAL_TWIN_PATH = 'digital-twin';
const TRIPS_PATH = 'trips';
const CATALOGS_PATH = 'catalogs';
const SETTINGS_PATH = 'settings';
const SECURITY_PATH = 'security';

// Rutas del panel (hijas de /admin), una pantalla por pestaña (con su detalle
// en Usuarios, Incidencias y Viajes). Se entra por los Viajes, lo que se mira a
// diario
export const ADMIN_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: TRIPS_PATH },
  {
    path: SIMULATION_PATH,
    title: 'Simulación · Admin',
    loadComponent: () =>
      import('./simulation/admin-simulation.page').then((m) => m.AdminSimulationPage),
  },
  {
    path: `${SIMULATION_PATH}/daily`,
    title: 'Simulación día a día · Admin',
    loadComponent: () =>
      import('./simulation/daily/admin-daily-simulation.page').then(
        (m) => m.AdminDailySimulationPage,
      ),
  },
  {
    path: DIGITAL_TWIN_PATH,
    title: 'Gemelo digital · Admin',
    loadComponent: () =>
      import('./digital-twin/admin-digital-twin.page').then((m) => m.AdminDigitalTwinPage),
  },
  {
    path: `${DIGITAL_TWIN_PATH}/diagram`,
    title: 'Esquema del gemelo · Admin',
    loadComponent: () =>
      import('./digital-twin/diagram/admin-twin-diagram.page').then((m) => m.AdminTwinDiagramPage),
  },
  {
    path: `${DIGITAL_TWIN_PATH}/suggestions`,
    title: 'Sugerencias del gemelo · Admin',
    loadComponent: () =>
      import('./digital-twin/suggestions/admin-twin-suggestions.page').then(
        (m) => m.AdminTwinSuggestionsPage,
      ),
  },
  {
    path: `${DIGITAL_TWIN_PATH}/calibration`,
    title: 'Calibración · Admin',
    loadComponent: () =>
      import('./digital-twin/admin-calibration.page').then((m) => m.AdminCalibrationPage),
  },
  {
    path: USERS_PATH,
    title: 'Usuarios · Admin',
    loadComponent: () => import('./users/admin-users.page').then((m) => m.AdminUsersPage),
  },
  {
    path: `${USERS_PATH}/:id`,
    title: 'Usuario · Admin',
    loadComponent: () =>
      import('./users/admin-user-detail.page').then((m) => m.AdminUserDetailPage),
  },
  {
    path: INCIDENTS_PATH,
    title: 'Incidencias · Admin',
    loadComponent: () =>
      import('./incidents/admin-incidents.page').then((m) => m.AdminIncidentsPage),
  },
  {
    path: `${INCIDENTS_PATH}/:id`,
    title: 'Incidencia · Admin',
    loadComponent: () =>
      import('./incidents/admin-incident-detail.page').then((m) => m.AdminIncidentDetailPage),
  },
  {
    path: TRIPS_PATH,
    title: 'Viajes · Admin',
    loadComponent: () => import('./trips/admin-trips.page').then((m) => m.AdminTripsPage),
  },
  {
    path: `${TRIPS_PATH}/:id`,
    title: 'Viaje · Admin',
    loadComponent: () =>
      import('./trips/admin-trip-detail.page').then((m) => m.AdminTripDetailPage),
  },
  {
    path: CATALOGS_PATH,
    title: 'Catálogos · Admin',
    loadComponent: () => import('./catalogs/admin-catalogs.page').then((m) => m.AdminCatalogsPage),
  },
  {
    path: SETTINGS_PATH,
    title: 'Ajustes · Admin',
    loadComponent: () => import('./settings/admin-settings.page').then((m) => m.AdminSettingsPage),
  },
  {
    path: SECURITY_PATH,
    title: 'Seguridad · Admin',
    loadComponent: () => import('./security/admin-security.page').then((m) => m.AdminSecurityPage),
  },
];
