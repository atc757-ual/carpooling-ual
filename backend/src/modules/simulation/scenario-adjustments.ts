import {
  BASELINE_OCCUPANCY,
  DEFAULT_CAPACITY,
  DRIVER_SHARE,
} from './engine/population';
import { STAFF_MORNING_SHARE } from './engine/staff';
import type { ScenarioConfig, ScenarioPair } from './scenario-config';
import { withOwnCarShare } from './sensitivity';

// Supuestos que el administrador cambia al lanzar una ejecución, sin tocar el
// escenario de referencia. La ejecución es exploratoria: no sirve para
// contrastar la hipótesis (docs/superpowers/specs/2026-12-12-ajustar-supuestos)
export interface ScenarioAdjustments {
  users?: number;
  ownCarShare?: number;
  adoptionRate?: number;
  timeWindowMin?: number;
  // Plazas de cada coche, con la del conductor
  vehicleCapacity?: number;
  cancellationRate?: number;
  // Parte de quienes se apuntan que conduce; el resto, pasajeros
  driverShare?: number;
  // Parte del personal con turno de mañana; el resto, de tarde
  staffMorningShare?: number;
  // Personas por coche de los alumnos que van en coche sin la app
  baselineOccupancy?: number;
}

const ADJUSTMENT_NAMES = [
  'users',
  'ownCarShare',
  'adoptionRate',
  'timeWindowMin',
  'vehicleCapacity',
  'cancellationRate',
  'driverShare',
  'staffMorningShare',
  'baselineOccupancy',
] as const satisfies readonly (keyof ScenarioAdjustments)[];

// Los valores del escenario. Sin valor, los que sortea para cada persona (la
// tolerancia de S3, la capacidad de S4): fijarlos siempre cambia algo
function currentValuesOf(config: ScenarioConfig): ScenarioAdjustments {
  const { parameters } = config;
  return {
    users: config.users,
    ownCarShare: config.modalSplit.own_car ?? 0,
    adoptionRate: config.adoptionRate,
    timeWindowMin:
      parameters.timeWindowRangeMin === undefined
        ? config.timeWindowMin
        : undefined,
    vehicleCapacity:
      parameters.vehicleCapacities === undefined ? DEFAULT_CAPACITY : undefined,
    cancellationRate: Number(parameters.cancellationRate ?? 0),
    driverShare: Number(parameters.driverShare ?? DRIVER_SHARE),
    staffMorningShare: Number(
      parameters.staffMorningShare ?? STAFF_MORNING_SHARE,
    ),
    baselineOccupancy: Number(
      parameters.baselineOccupancy ?? BASELINE_OCCUPANCY,
    ),
  };
}

// Solo los ajustes que cambian algo; null si no queda ninguno (la ejecución
// es la del escenario tal cual)
export function effectiveAdjustments(
  scenario: ScenarioConfig,
  adjustments: ScenarioAdjustments | undefined,
): ScenarioAdjustments | null {
  if (adjustments === undefined) {
    return null;
  }
  const current = currentValuesOf(scenario);
  const changed = ADJUSTMENT_NAMES.filter(
    (name) =>
      adjustments[name] !== undefined && adjustments[name] !== current[name],
  );
  return changed.length === 0
    ? null
    : Object.fromEntries(changed.map((name) => [name, adjustments[name]]));
}

// Usuarios, coche propio, turnos del personal y ocupación de los alumnos: la
// población, la misma en el escenario y la base
function withPopulation(
  config: ScenarioConfig,
  {
    users,
    ownCarShare,
    staffMorningShare,
    baselineOccupancy,
  }: ScenarioAdjustments,
): ScenarioConfig {
  const parameters = { ...config.parameters };
  if (staffMorningShare !== undefined) {
    parameters.staffMorningShare = staffMorningShare;
  }
  if (baselineOccupancy !== undefined) {
    parameters.baselineOccupancy = baselineOccupancy;
  }
  const sized = { ...config, users: users ?? config.users, parameters };
  return ownCarShare === undefined
    ? sized
    : withOwnCarShare(sized, ownCarShare);
}

function withCarpooling(
  config: ScenarioConfig,
  {
    adoptionRate,
    timeWindowMin,
    vehicleCapacity,
    cancellationRate,
    driverShare,
  }: ScenarioAdjustments,
): ScenarioConfig {
  const parameters = { ...config.parameters };
  if (timeWindowMin !== undefined) {
    // El rango de S3 manda sobre la tolerancia fija: se quita
    delete parameters.timeWindowRangeMin;
  }
  if (vehicleCapacity !== undefined) {
    parameters.vehicleCapacities = [vehicleCapacity];
  }
  if (cancellationRate !== undefined) {
    parameters.cancellationRate = cancellationRate;
  }
  if (driverShare !== undefined) {
    parameters.driverShare = driverShare;
  }
  return {
    ...config,
    adoptionRate: adoptionRate ?? config.adoptionRate,
    timeWindowMin: timeWindowMin ?? config.timeWindowMin,
    parameters,
  };
}

// La pareja escenario-base con los ajustes aplicados
export function applyAdjustments(
  { scenario, baseline }: ScenarioPair,
  adjustments: ScenarioAdjustments,
): ScenarioPair {
  return {
    scenario: withCarpooling(
      withPopulation(scenario, adjustments),
      adjustments,
    ),
    baseline: withPopulation(baseline, adjustments),
  };
}
