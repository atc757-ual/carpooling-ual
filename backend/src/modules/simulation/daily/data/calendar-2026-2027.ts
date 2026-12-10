// Calendario del curso 2026/27 para la simulación diaria. Transcrito del
// Calendario Académico de Grados de la UAL (aprobado en Consejo de Gobierno
// el 03/12/2025), que ya marca los festivos nacionales, autonómicos y locales.
// Se cambia solo con una fuente nueva, subiendo CALENDAR_VERSION: cada día
// simulado guarda la versión con la que se hizo.

export const CALENDAR_VERSION = 'ual-grados-2026-27@2025-12-03';

export const UAL_CALENDAR_SOURCE =
  'https://www.ual.es/download_file/view/166765/76684';
// Fiestas laborales de Andalucía: 2026, Decreto 101/2025 (BOJA 93, de
// 19/05/2025); 2027, Decreto 84/2026 (BOJA 84, de 05/05/2026)
export const BOJA_2026_SOURCE = 'https://juntadeandalucia.es/boja/2025/93/1';
export const BOJA_2027_SOURCE =
  'https://www.juntadeandalucia.es/eboja/2026/84/BOJA26-084-00002-5812-01_00337048.pdf';
// Fiestas locales de 2027 (Almería: 24/06 y 28/08)
export const BOJA_LOCAL_2027_SOURCE =
  'https://juntadeandalucia.es/boja/2026/210/25';

// Primer y último día del calendario de la UAL (del 05/09/2027 empieza el
// curso siguiente)
export const COURSE_FIRST_DAY = '2026-09-01';
export const COURSE_LAST_DAY = '2027-09-04';

export type PeriodType = 'teaching' | 'exams';

interface Period {
  from: string;
  to: string;
  type: PeriodType;
}

// Periodos de docencia (amarillo) y de exámenes (verde). El resto de días
// laborables del curso son no lectivos: los grises (Navidad, Semana Santa) y
// los naranjas («otras actividades académicas», sin clases ni exámenes;
// decidido con el autor el 09/12/2026). Las fiestas patronales de cada
// facultad y la Jornada de Bienvenida (08/10/2026) son docencia: solo libra
// una facultad o una tarde.
export const PERIODS: readonly Period[] = [
  { from: '2026-09-14', to: '2026-12-22', type: 'teaching' },
  // Primer cuatrimestre: ordinaria y extraordinaria
  { from: '2027-01-08', to: '2027-01-23', type: 'exams' },
  { from: '2027-02-01', to: '2027-02-13', type: 'exams' },
  // Segundo cuatrimestre, con Semana Santa (22-28/03) fuera
  { from: '2027-02-15', to: '2027-03-21', type: 'teaching' },
  { from: '2027-03-29', to: '2027-05-28', type: 'teaching' },
  // Segundo cuatrimestre: ordinaria y extraordinaria
  { from: '2027-06-07', to: '2027-06-19', type: 'exams' },
  { from: '2027-06-28', to: '2027-07-10', type: 'exams' },
];

interface Holiday {
  date: string;
  name: string;
  source: string;
}

// Festivos de lunes a viernes; los de sábado o domingo ya son fin de semana
export const HOLIDAYS: readonly Holiday[] = [
  {
    date: '2026-10-12',
    name: 'Fiesta Nacional de España',
    source: BOJA_2026_SOURCE,
  },
  {
    date: '2026-11-02',
    name: 'Todos los Santos (trasladado)',
    source: BOJA_2026_SOURCE,
  },
  {
    date: '2026-12-07',
    name: 'Día de la Constitución (trasladado)',
    source: BOJA_2026_SOURCE,
  },
  {
    date: '2026-12-08',
    name: 'Inmaculada Concepción',
    source: BOJA_2026_SOURCE,
  },
  { date: '2026-12-25', name: 'Natividad del Señor', source: BOJA_2026_SOURCE },
  { date: '2027-01-01', name: 'Año Nuevo', source: BOJA_2027_SOURCE },
  { date: '2027-01-06', name: 'Epifanía del Señor', source: BOJA_2027_SOURCE },
  {
    date: '2027-03-01',
    name: 'Día de Andalucía (trasladado)',
    source: BOJA_2027_SOURCE,
  },
  { date: '2027-03-25', name: 'Jueves Santo', source: BOJA_2027_SOURCE },
  { date: '2027-03-26', name: 'Viernes Santo', source: BOJA_2027_SOURCE },
  {
    date: '2027-06-24',
    name: 'San Juan (fiesta local de Almería)',
    source: BOJA_LOCAL_2027_SOURCE,
  },
  {
    date: '2027-08-16',
    name: 'Asunción de la Virgen (trasladado)',
    source: BOJA_2027_SOURCE,
  },
];
