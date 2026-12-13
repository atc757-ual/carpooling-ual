import {
  alertCircleOutline,
  carOutline,
  peopleOutline,
  pulseOutline,
  settingsOutline,
} from 'ionicons/icons';

// Una pestaña de una sección: una pantalla con su propia ruta (hija de /admin)
export interface AdminTab {
  path: string;
  label: string;
}

// Secciones del panel de administración (bloque b, CU-12 y RF-25), en el orden
// de la navegación. Las que juntan varias pantallas las enseñan en pestañas;
// el enlace del menú lleva a la primera
export interface AdminSection {
  path: string;
  label: string;
  icon: string;
  tabs?: readonly AdminTab[];
}

export const DIGITAL_TWIN_TABS: readonly AdminTab[] = [
  { path: 'digital-twin', label: 'En vivo' },
  { path: 'digital-twin/diagram', label: 'Esquema' },
  { path: 'simulation', label: 'Simulación' },
  { path: 'simulation/daily', label: 'Día a día' },
  { path: 'digital-twin/suggestions', label: 'Sugerencias' },
  { path: 'digital-twin/calibration', label: 'Calibración' },
];

export const CONFIGURATION_TABS: readonly AdminTab[] = [
  { path: 'settings', label: 'Ajustes' },
  { path: 'catalogs', label: 'Catálogos' },
  { path: 'security', label: 'Seguridad' },
];

export const ADMIN_SECTIONS: readonly AdminSection[] = [
  {
    path: 'digital-twin',
    label: 'Gemelo digital',
    icon: pulseOutline,
    tabs: DIGITAL_TWIN_TABS,
  },
  {
    path: 'users',
    label: 'Usuarios',
    icon: peopleOutline,
  },
  {
    path: 'trips',
    label: 'Viajes',
    icon: carOutline,
  },
  {
    path: 'incidents',
    label: 'Incidencias',
    icon: alertCircleOutline,
  },
  {
    path: 'settings',
    label: 'Configuración',
    icon: settingsOutline,
    tabs: CONFIGURATION_TABS,
  },
];

export const INCIDENTS_SECTION_PATH = 'incidents';

// La sección de una URL del panel (/admin/simulation?x=1 → Gemelo digital):
// la que tiene esa pantalla como enlace o como pestaña; con su detalle
// (/admin/users/:id) también cuenta
export function sectionOfUrl(url: string): AdminSection | undefined {
  const path = url.split(/[?#]/)[0].replace(/^\/admin\/?/, '');
  const owns = (screen: string): boolean => path === screen || path.startsWith(screen + '/');
  return ADMIN_SECTIONS.find(
    (section) => owns(section.path) || section.tabs?.some((tab) => owns(tab.path)),
  );
}
