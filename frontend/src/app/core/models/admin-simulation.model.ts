// Simulación de escenarios en el panel (API /api/admin/simulations, RF-15 a
// RF-20)

export interface ScenarioConfig {
  code: string;
  name: string;
  users: number;
  adoptionRate: number;
  modalSplit: Record<string, number>;
  timeWindowMin: number;
  parameters: Record<string, unknown>;
}

export interface SimulationScenario extends ScenarioConfig {
  '@type'?: 'SimulationScenario';
  id: string;
  // Réplicas por defecto
  replicas: number;
}

// Supuestos que se cambian solo para una ejecución. Partes de 0 a 1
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

export type SimulationRunStatus = 'queued' | 'running' | 'finished' | 'failed' | 'cancelled';

export interface SimulationRun {
  '@type'?: 'SimulationRun';
  id: string;
  href: string;
  scenario: string;
  baselineScenario: string;
  scenarioConfig: { scenario: ScenarioConfig; baseline: ScenarioConfig };
  // Supuestos distintos a los del escenario: ejecución exploratoria. Null si
  // es el escenario tal cual
  adjustments: ScenarioAdjustments | null;
  replicas: number;
  seed: number;
  status: SimulationRunStatus;
  progress: number;
  requestedBy: string | null;
  snapshotAt: string;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  errorCode: string | null;
  criterionMet: boolean | null;
}

// Media, desviación típica e intervalo de confianza del 95 %
export interface MetricStat {
  mean: number;
  sd: number;
  ciLow: number;
  ciHigh: number;
}

// Una variante de HE2: el mismo día con retrasos, con o sin gemelo digital
export interface TwinVariantStats {
  relocated: MetricStat;
  recoveryPct: MetricStat;
  waitMinPerAffected: MetricStat;
  arrivalDelayMinPerAffected: MetricStat;
}

// HE2 (exploratoria): lo que aporta el gemelo cuando un conductor se retrasa
export interface TwinAblation {
  affectedPassengers: MetricStat;
  searchedPassengers: MetricStat;
  withTwin: TwinVariantStats;
  withoutTwin: TwinVariantStats;
  // Recuperación con gemelo menos sin él, pareada por réplica
  recoveryGain: {
    alpha: number;
    replicas: number;
    meanDifference: number;
    lowerBound: number;
    rejectsNull: boolean;
  };
  waitSaved: MetricStat;
  arrivalDelaySaved: MetricStat;
}

export interface ComparedStat {
  scenario: MetricStat;
  baseline: MetricStat;
}

export interface SlotSeries {
  slot: string;
  vehicles: number;
  baselineVehicles: number;
}

export interface SimulationResults {
  '@type'?: 'SimulationResults';
  href: string;
  replicas: number;
  criterionMet: boolean;
  summary: {
    vehiclesUsed: ComparedStat;
    averageOccupancy: ComparedStat;
    vehiclesAvoidedPct: MetricStat;
    requestsCoveredPct: MetricStat;
    matchingP95Ms: MetricStat;
    recoveryPct: MetricStat | null;
    // Vehículos evitados a la ida y a la vuelta; null en las ejecuciones de
    // antes de simular la vuelta
    legs: { toCampusAvoidedPct: MetricStat; fromCampusAvoidedPct: MetricStat } | null;
    // Viajes de los conductores por réplica: hechos, caducados sin pasajeros
    // y cancelados; null en las de antes
    tripStates: { finished: MetricStat; expired: MetricStat; cancelled: MetricStat } | null;
    // Quienes iban en bus o de otra forma y se apuntan: tramos con plaza, %
    // cubierto y coches de más; null en las ejecuciones de antes
    otherMode?: {
      coveredTrips: MetricStat;
      coveredPct: MetricStat;
      addedVehicles: MetricStat;
      // Minutos que gana cada tramo frente al bus de su núcleo; null en las
      // de antes de medirlo
      minutesSavedPerTrip?: MetricStat | null;
    } | null;
    // Lo que aportan los viajes reales de la copia del gemelo (paso 2b): los
    // que se ofrecen, los que llevan a alguien, los tramos que cubren y su
    // parte de los cubiertos; null en las ejecuciones de antes
    realTrips?: {
      offeredTrips: MetricStat;
      usedTrips: MetricStat;
      coveredTrips: MetricStat;
      coveredSharePct: MetricStat;
    } | null;
    // Solo en S5; null en los demás y en las ejecuciones de antes
    twinAblation?: TwinAblation | null;
  };
  series: SlotSeries[];
}

export interface StartSimulation {
  scenario: string;
  baselineScenario?: string;
  replicas?: number;
  seed: number;
  adjustments?: ScenarioAdjustments;
}

// Análisis de sensibilidad (API /api/admin/simulation-sweeps, capítulo 11):
// el mismo escenario con varios valores de un supuesto
export type SweepParameter = 'ownCarShare' | 'adoptionRate' | 'nonCarAdoptionRate' | 'detourWeight';

// Filtro por recompensa: si se recomienda un valor frente al primero (el
// actual), con las mismas semillas
export type RewardReason =
  'better' | 'not_significant' | 'coverage_below_criterion' | 'not_enough_replicas';

export interface RewardVerdict {
  isAccepted: boolean;
  reason: RewardReason;
  replicas: number;
  vehiclesSavedMean: number;
  requestsCoveredPct: number;
}
export type SweepStatus = 'running' | 'finished' | 'stopped';

export interface SweepVariant {
  value: number;
  runId: string | null;
  runHref: string | null;
  status: SimulationRunStatus | null;
  progress: number;
  vehiclesAvoidedPct: number | null;
  vehiclesAvoidedCiLow: number | null;
  vehiclesAvoidedCiHigh: number | null;
  requestsCoveredPct: number | null;
  // Quienes iban en bus u otro modo: % de sus tramos con plaza y minutos que
  // ganan frente al bus (null mientras no ha terminado o en las de antes)
  otherModeCoveredPct?: number | null;
  minutesSavedPerTrip?: number | null;
  rejectsNull: boolean | null;
  criterionMet: boolean | null;
  // Frente al primer valor; null en el primero y mientras no han terminado
  verdict: RewardVerdict | null;
}

export interface SimulationSweep {
  '@type'?: 'SimulationSweep';
  id: string;
  href: string;
  scenario: string;
  baselineScenario: string;
  parameter: SweepParameter;
  replicas: number;
  seed: number;
  status: SweepStatus;
  variants: SweepVariant[];
  createdAt: string;
}

export interface StartSweep extends StartSimulation {
  parameter: SweepParameter;
  values: number[];
}
