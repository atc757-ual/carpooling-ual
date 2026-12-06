import { ApiProperty } from '@nestjs/swagger';
import { API_PREFIX } from '../../../app.setup';
import type { SimulationRun } from '../entities/simulation-run.entity';
import type { RewardReason, RewardVerdict } from '../reward-filter';
import { SWEEP_PARAMETERS } from '../sensitivity';
import type { SweepParameter } from '../sensitivity';
import { SIMULATION_RUN_STATUSES } from '../simulation-run-status';
import type { SimulationRunStatus } from '../simulation-run-status';
import type {
  SimulationSweep,
  SweepStatus,
} from '../simulation-sweeps.service';
import { simulationHref } from './simulation-run.resource';

function simulationSweepHref(id: string): string {
  return `/${API_PREFIX}/admin/simulation-sweeps/${id}`;
}

const REWARD_REASONS: readonly RewardReason[] = [
  'better',
  'not_significant',
  'coverage_below_criterion',
  'not_enough_replicas',
];

// Filtro por recompensa: si se recomienda este valor frente al primero
class RewardVerdictResource {
  @ApiProperty({
    description:
      'Recommended: fewer vehicles than the first value (paired t, same seeds) covering at least 70 % of the requests',
  })
  isAccepted: boolean;

  @ApiProperty({ enum: REWARD_REASONS })
  reason: RewardReason;

  @ApiProperty({ example: 30, description: 'Replicas paired by seed' })
  replicas: number;

  @ApiProperty({
    example: 1.4,
    description: 'Vehicles saved per replica against the first value (mean)',
  })
  vehiclesSavedMean: number;

  @ApiProperty({ example: 74.2, description: 'Mean % of requests covered' })
  requestsCoveredPct: number;
}

// Una variante del barrido: su ejecución y, si ha terminado, lo que decide el
// criterio de éxito
class SweepVariantResource {
  @ApiProperty({ example: 0.3, description: 'Value of the parameter' })
  value: number;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description: 'null until it starts',
  })
  runId: string | null;

  @ApiProperty({ nullable: true })
  runHref: string | null;

  @ApiProperty({ enum: SIMULATION_RUN_STATUSES, nullable: true })
  status: SimulationRunStatus | null;

  @ApiProperty({ example: 12, description: 'Finished replicas' })
  progress: number;

  @ApiProperty({ example: 16.2, nullable: true, description: 'Mean %' })
  vehiclesAvoidedPct: number | null;

  @ApiProperty({ example: 14.1, nullable: true, description: '95 % CI' })
  vehiclesAvoidedCiLow: number | null;

  @ApiProperty({ example: 18.3, nullable: true, description: '95 % CI' })
  vehiclesAvoidedCiHigh: number | null;

  @ApiProperty({ example: 72.5, nullable: true, description: 'Mean %' })
  requestsCoveredPct: number | null;

  @ApiProperty({
    example: 64.3,
    nullable: true,
    description:
      'People who came by public transport or another mode: mean % of their requested trips that got a seat',
  })
  otherModeCoveredPct: number | null;

  @ApiProperty({
    example: 18.5,
    nullable: true,
    description:
      'Mean minutes each of those trips saves against the bus from its town (null for runs from before it was measured)',
  })
  minutesSavedPerTrip: number | null;

  @ApiProperty({ nullable: true, description: 'HE0 rejected (paired test)' })
  rejectsNull: boolean | null;

  @ApiProperty({ nullable: true })
  criterionMet: boolean | null;

  @ApiProperty({
    type: RewardVerdictResource,
    nullable: true,
    description:
      'Against the first value (the current one); null for the first and while either is not finished',
  })
  verdict: RewardVerdictResource | null;
}

export class SimulationSweepResource {
  @ApiProperty({ enum: ['SimulationSweep'] })
  '@type': 'SimulationSweep';

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    example:
      '/api/admin/simulation-sweeps/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90',
  })
  href: string;

  @ApiProperty({ example: 'S1' })
  scenario: string;

  @ApiProperty({ example: 'S0' })
  baselineScenario: string;

  @ApiProperty({ enum: SWEEP_PARAMETERS })
  parameter: SweepParameter;

  @ApiProperty({ example: 30 })
  replicas: number;

  @ApiProperty({ example: 20261101 })
  seed: number;

  @ApiProperty({
    enum: ['running', 'finished', 'stopped'],
    description: 'stopped: a variant failed, was cancelled or could not start',
  })
  status: SweepStatus;

  @ApiProperty({ type: [SweepVariantResource] })
  variants: SweepVariantResource[];

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

function toVariant(
  value: number,
  run: SimulationRun | undefined,
  verdict: RewardVerdict | null,
): SweepVariantResource {
  return {
    value,
    ...runFields(run),
    ...summaryFields(run?.summary ?? null),
    verdict,
  };
}

// La ejecución de la variante (sin ella, aún no ha empezado)
function runFields(run: SimulationRun | undefined) {
  if (run === undefined) {
    return {
      runId: null,
      runHref: null,
      status: null,
      progress: 0,
      criterionMet: null,
    };
  }
  return {
    runId: run.id,
    runHref: simulationHref(run.id),
    status: run.status,
    progress: run.progress,
    criterionMet: run.criterionMet,
  };
}

// Sus cifras, cuando ha terminado
function summaryFields(summary: SimulationRun['summary']) {
  if (summary === null) {
    return {
      vehiclesAvoidedPct: null,
      vehiclesAvoidedCiLow: null,
      vehiclesAvoidedCiHigh: null,
      requestsCoveredPct: null,
      otherModeCoveredPct: null,
      minutesSavedPerTrip: null,
      rejectsNull: null,
    };
  }
  return {
    vehiclesAvoidedPct: summary.vehiclesAvoidedPct.mean,
    vehiclesAvoidedCiLow: summary.vehiclesAvoidedPct.ciLow,
    vehiclesAvoidedCiHigh: summary.vehiclesAvoidedPct.ciHigh,
    requestsCoveredPct: summary.requestsCoveredPct.mean,
    otherModeCoveredPct: summary.otherMode?.coveredPct.mean ?? null,
    minutesSavedPerTrip: summary.otherMode?.minutesSavedPerTrip?.mean ?? null,
    rejectsNull: summary.vehiclesReduction?.rejectsNull ?? null,
  };
}

export function toSimulationSweepResource(
  sweep: SimulationSweep,
): SimulationSweepResource {
  const [first] = sweep.runs;
  return {
    '@type': 'SimulationSweep',
    id: sweep.id,
    href: simulationSweepHref(sweep.id),
    scenario: first.scenarioConfig.scenario.code,
    baselineScenario: first.scenarioConfig.baseline.code,
    parameter: sweep.plan.parameter,
    replicas: first.replicas,
    seed: first.seed,
    status: sweep.status,
    variants: sweep.plan.values.map((value, index) =>
      toVariant(value, sweep.runs[index], sweep.verdicts[index] ?? null),
    ),
    createdAt: first.createdAt.toISOString(),
  };
}
