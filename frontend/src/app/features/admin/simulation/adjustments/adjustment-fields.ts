import {
  ScenarioAdjustments,
  ScenarioConfig,
} from '../../../../core/models/admin-simulation.model';
import { formatNumber } from '../simulation-labels';

// Los supuestos que se pueden cambiar al lanzar una ejecución: sus límites
// (los mismos que la API), cómo se escriben y cómo se cuentan. Funciones puras

export type AdjustmentName = keyof ScenarioAdjustments;
export type AdjustmentDrafts = Readonly<Record<AdjustmentName, string>>;

interface AdjustmentField {
  name: AdjustmentName;
  label: string;
  // Lo que se escribe: porcentajes de 0 a 100 o números enteros
  isPercent: boolean;
  min: number;
  max: number;
  // De cuánto en cuánto, en lo que se escribe; sin él, los porcentajes admiten
  // un decimal y los demás, enteros
  step?: number;
  // Toda la fila: su etiqueta no cabe en media
  isWide?: boolean;
  // De dónde salen los valores que se suelen probar, antes de los límites
  sources?: string;
  // El valor del escenario; null si lo sortea para cada persona
  valueOf(config: ScenarioConfig): number | null;
  describe(value: number): string;
}

const DEFAULT_CAPACITY = 4;
// Conductores entre quienes se apuntan, si el escenario no lo trae (population.ts)
const DEFAULT_DRIVER_SHARE = 0.4;
// El reparto de turnos del personal, si el escenario no lo trae (staff.ts)
const DEFAULT_STAFF_MORNING_SHARE = 0.8;
// Personas por coche de los alumnos sin la app, si el escenario no lo trae
// (population.ts)
const DEFAULT_BASELINE_OCCUPANCY = 1.2;

const percentText = (value: number): string => `${formatNumber(value * 100, 2)} %`;

export const ADJUSTMENT_FIELDS: readonly AdjustmentField[] = [
  {
    name: 'users',
    label: 'Usuarios',
    isPercent: false,
    min: 100,
    max: 50_000,
    valueOf: (config) => config.users,
    describe: (value) => `${formatNumber(value, 0)} usuarios`,
  },
  {
    name: 'ownCarShare',
    label: 'En coche (%)',
    isPercent: true,
    min: 5,
    max: 100,
    valueOf: (config) => config.modalSplit['own_car'] ?? 0,
    describe: (value) => `${percentText(value)} en su coche`,
  },
  {
    name: 'adoptionRate',
    label: 'Se apuntan (%)',
    isPercent: true,
    min: 5,
    max: 100,
    valueOf: (config) => config.adoptionRate,
    describe: (value) => `adopción del ${percentText(value)}`,
  },
  {
    name: 'timeWindowMin',
    label: 'Margen (min)',
    isPercent: false,
    min: 5,
    max: 60,
    valueOf: (config) =>
      config.parameters['timeWindowRangeMin'] === undefined ? config.timeWindowMin : null,
    describe: (value) => `margen de ${value} min`,
  },
  {
    name: 'vehicleCapacity',
    label: 'Plazas por coche',
    isPercent: false,
    min: 2,
    max: 9,
    valueOf: (config) =>
      config.parameters['vehicleCapacities'] === undefined ? DEFAULT_CAPACITY : null,
    describe: (value) => `coches de ${value} plazas`,
  },
  {
    name: 'cancellationRate',
    label: 'Cancelan (%)',
    isPercent: true,
    min: 0,
    max: 50,
    valueOf: (config) => Number(config.parameters['cancellationRate'] ?? 0),
    describe: (value) => `${percentText(value)} de cancelaciones`,
  },
  {
    name: 'driverShare',
    label: 'Conducen, de quienes se apuntan (%)',
    isPercent: true,
    min: 10,
    max: 60,
    step: 5,
    isWide: true,
    valueOf: (config) => Number(config.parameters['driverShare'] ?? DEFAULT_DRIVER_SHARE),
    describe: (value) => `${percentText(value)} de conductores entre quienes se apuntan`,
  },
  {
    name: 'staffMorningShare',
    label: 'Personal de mañana (%)',
    isPercent: true,
    min: 50,
    max: 100,
    step: 5,
    isWide: true,
    valueOf: (config) =>
      Number(config.parameters['staffMorningShare'] ?? DEFAULT_STAFF_MORNING_SHARE),
    describe: (value) => `${percentText(value)} del personal de mañana`,
  },
  {
    name: 'baselineOccupancy',
    label: 'Personas por coche sin la app (alumnos)',
    isPercent: false,
    min: 1,
    max: 2,
    step: 0.01,
    isWide: true,
    sources: '1,2 y 1,3: DGT e IDAE (2019); 1,97: encuesta de la UAL (2010).',
    valueOf: (config) =>
      Number(config.parameters['baselineOccupancy'] ?? DEFAULT_BASELINE_OCCUPANCY),
    describe: (value) => `${formatNumber(value, 2)} personas por coche sin la app`,
  },
];

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

// Lo que sale escrito al elegir el escenario: sus valores, y vacío lo que
// sortea para cada persona (el margen de S3, las plazas de S4)
export function draftsOf(config: ScenarioConfig | undefined): AdjustmentDrafts {
  const entries = ADJUSTMENT_FIELDS.map(({ name, isPercent, valueOf }) => {
    const value = config ? valueOf(config) : null;
    const typed = String(value !== null && isPercent ? round(value * 100) : (value ?? ''));
    return [name, typed.replace('.', ',')];
  });
  return Object.fromEntries(entries) as AdjustmentDrafts;
}

export interface ReadAdjustments {
  // Solo lo que cambia el escenario; null si no cambia nada
  adjustments: ScenarioAdjustments | null;
  errors: Partial<Record<AdjustmentName, string>>;
}

// El valor escrito, en la escala de la API; null si no vale. Los porcentajes
// admiten un decimal, salvo el que ya trae el escenario (36,35 %) y los que van
// por pasos
function parse(field: AdjustmentField, text: string): number | null {
  const typed = Number(text.replace(',', '.'));
  const isInRange = Number.isFinite(typed) && typed >= field.min && typed <= field.max;
  const step = field.step ?? (field.isPercent ? 0.1 : 1);
  const isPrecise = Number.isInteger(round(typed / step));
  if (!isInRange || !isPrecise) {
    return null;
  }
  return field.isPercent ? round(typed / 100) : typed;
}

// Lo escrito frente al escenario. Un campo vacío deja el valor del escenario
export function readAdjustments(config: ScenarioConfig, drafts: AdjustmentDrafts): ReadAdjustments {
  const initial = draftsOf(config);
  const adjustments: ScenarioAdjustments = {};
  const errors: ReadAdjustments['errors'] = {};
  for (const field of ADJUSTMENT_FIELDS) {
    const text = drafts[field.name].trim();
    if (text === '' || text === initial[field.name]) {
      continue;
    }
    const value = parse(field, text);
    if (value === null) {
      errors[field.name] = rangeHint(field);
    } else if (value !== field.valueOf(config)) {
      adjustments[field.name] = value;
    }
  }
  return { adjustments: Object.keys(adjustments).length > 0 ? adjustments : null, errors };
}

// «De 5 a 60.», «De 50 a 100, de 5 en 5.»; si el escenario lo sortea, lo dice
export function fieldHint(field: AdjustmentField, config: ScenarioConfig): string {
  const isRandom = field.valueOf(config) === null;
  const hints = [isRandom ? 'Vacío, al azar.' : '', field.sources ?? '', rangeHint(field)];
  return hints.filter((hint) => hint !== '').join(' ');
}

function rangeHint({ min, max, step }: AdjustmentField): string {
  const range = `De ${formatNumber(min, 0)} a ${formatNumber(max, 0)}`;
  if (step === undefined) {
    return `${range}.`;
  }
  return step === 0.01 ? `${range}, con dos decimales.` : `${range}, de ${step} en ${step}.`;
}

// «adopción del 50 % · margen de 30 min»
export function adjustmentsSummary(adjustments: ScenarioAdjustments): string {
  return ADJUSTMENT_FIELDS.flatMap(({ name, describe }) => {
    const value = adjustments[name];
    return value === undefined ? [] : [describe(value)];
  }).join(' · ');
}
