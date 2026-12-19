import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Page, PageRequest } from '../../shared/pagination/page';
import { SimulationResult } from './entities/simulation-result.entity';
import { SimulationRun } from './entities/simulation-run.entity';
import { SimulationAlreadyRunningError } from './errors/simulation-already-running.error';
import { SimulationSweepNotFoundError } from './errors/simulation-sweep-not-found.error';
import { rewardVerdict, type RewardVerdict } from './reward-filter';
import { nextVariant } from './sensitivity';
import type { SweepParameter, SweepPlan } from './sensitivity';
import { ACTIVE_RUN_STATUSES } from './simulation-run-status';
import { SimulationsService } from './simulations.service';
import type { StartSimulationInput } from './simulations.service';
import type { ScenarioAdjustments } from './scenario-adjustments';

export type SweepStatus = 'running' | 'finished' | 'stopped';

interface StartSweepInput extends Omit<StartSimulationInput, 'sweep'> {
  parameter: SweepParameter;
  values: number[];
}

// Un barrido: sus ejecuciones, en el orden de las variantes
export interface SimulationSweep {
  id: string;
  plan: SweepPlan;
  status: SweepStatus;
  runs: SimulationRun[];
  // Filtro por recompensa: cada valor frente al primero (el actual), cuando
  // los dos han terminado; null para el primero y los que no han terminado
  verdicts: (RewardVerdict | null)[];
}

const ACTIVE: ReadonlySet<string> = new Set(ACTIVE_RUN_STATUSES);

// Si se ajusta el mismo supuesto que se varía, manda el barrido: ese ajuste
// se quita para que la ejecución no lo guarde como si se hubiera usado
export function withoutSwept(
  adjustments: ScenarioAdjustments | undefined,
  parameter: SweepParameter,
): ScenarioAdjustments | undefined {
  if (adjustments === undefined) {
    return undefined;
  }
  const kept = Object.fromEntries(
    Object.entries(adjustments).filter(([name]) => name !== parameter),
  ) as ScenarioAdjustments;
  return Object.keys(kept).length === 0 ? undefined : kept;
}

// En curso mientras quede alguna variante por terminar y la última siga viva;
// parado si una falló, se canceló o no se pudo lanzar la siguiente
export function sweepStatus(
  plan: SweepPlan,
  runs: SimulationRun[],
): SweepStatus {
  const finished = runs.filter((run) => run.status === 'finished').length;
  if (finished === plan.values.length) {
    return 'finished';
  }
  const last = runs.at(-1);
  return last !== undefined && ACTIVE.has(last.status) ? 'running' : 'stopped';
}

// Análisis de sensibilidad (capítulo 11, paso 5): lanza la primera variante y,
// cada vez que una termina bien, la siguiente. Cada variante es una ejecución
// normal (con su evento, sus resultados y su CSV); el barrido las agrupa
@Injectable()
export class SimulationSweepsService {
  private readonly logger = new Logger(SimulationSweepsService.name);

  constructor(
    private readonly simulationsService: SimulationsService,
    @InjectRepository(SimulationRun)
    private readonly runsRepository: Repository<SimulationRun>,
    @InjectRepository(SimulationResult)
    private readonly resultsRepository: Repository<SimulationResult>,
  ) {
    simulationsService.onRunEnded((run) => this.handleRunEnded(run));
  }

  async start(
    adminId: string,
    input: StartSweepInput,
  ): Promise<SimulationSweep> {
    const { parameter, values, adjustments, ...run } = input;
    const plan: SweepPlan = { parameter, values };
    const id = randomUUID();
    const kept = withoutSwept(adjustments, parameter);
    await this.simulationsService.start(adminId, {
      ...run,
      ...(kept && { adjustments: kept }),
      sweep: { id, plan, variant: { parameter, value: values[0] } },
    });
    return this.get(id);
  }

  async get(sweepId: string): Promise<SimulationSweep> {
    const runs = await this.runsRepository.find({
      where: { sweepId },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const plan = runs[0]?.scenarioConfig.sweep;
    if (plan === undefined) {
      throw new SimulationSweepNotFoundError(sweepId);
    }
    return {
      id: sweepId,
      plan,
      status: sweepStatus(plan, runs),
      runs,
      verdicts: await this.verdictsOf(runs),
    };
  }

  // Las réplicas de las ejecuciones terminadas, en una sola consulta, y el
  // veredicto de cada una frente a la primera
  private async verdictsOf(
    runs: readonly SimulationRun[],
  ): Promise<(RewardVerdict | null)[]> {
    const finishedIds = runs
      .filter(({ status }) => status === 'finished')
      .map(({ id }) => id);
    const rows =
      finishedIds.length < 2
        ? []
        : await this.resultsRepository.find({
            select: {
              runId: true,
              seed: true,
              vehicleCount: true,
              coveredRequestsRate: true,
            },
            where: { runId: In(finishedIds) },
          });
    const outcomesOf = (runId: string) =>
      rows
        .filter((row) => row.runId === runId)
        .map(({ seed, vehicleCount, coveredRequestsRate }) => ({
          seed,
          vehicles: vehicleCount,
          requestsCoveredPct: coveredRequestsRate * 100,
        }));
    const [current, ...others] = runs;
    if (current === undefined || !finishedIds.includes(current.id)) {
      return runs.map(() => null);
    }
    const reference = outcomesOf(current.id);
    return [
      null,
      ...others.map((run) =>
        finishedIds.includes(run.id)
          ? rewardVerdict(reference, outcomesOf(run.id))
          : null,
      ),
    ];
  }

  // Los barridos, el más reciente primero
  async list(page: PageRequest): Promise<Page<SimulationSweep>> {
    const query = this.runsRepository
      .createQueryBuilder('run')
      .select('run.sweep_id', 'id')
      .addSelect('MIN(run.created_at)', 'created')
      .where('run.sweep_id IS NOT NULL')
      .groupBy('run.sweep_id');
    const total = (await query.clone().getRawMany()).length;
    const ids = await query
      .orderBy('created', 'DESC')
      .addOrderBy('id', 'ASC')
      .offset(page.offset)
      .limit(page.limit)
      .getRawMany<{ id: string }>();
    const items = await Promise.all(ids.map(({ id }) => this.get(id)));
    return { items, total };
  }

  private async handleRunEnded(run: SimulationRun): Promise<void> {
    const plan = run.scenarioConfig.sweep;
    if (run.sweepId === null || plan === undefined) {
      return;
    }
    if (run.status !== 'finished') {
      return;
    }
    const done = await this.runsRepository.countBy({ sweepId: run.sweepId });
    const variant = nextVariant(plan, done);
    if (variant === null) {
      return;
    }
    try {
      await this.simulationsService.start(run.requestedBy, {
        scenarioCode: run.scenarioConfig.scenario.code,
        baselineCode: run.scenarioConfig.baseline.code,
        replicas: run.replicas,
        seed: run.seed,
        // Cada variante, con los mismos supuestos ajustados que la primera
        ...(run.scenarioConfig.adjustments && {
          adjustments: run.scenarioConfig.adjustments,
        }),
        sweep: { id: run.sweepId, plan, variant },
      });
    } catch (error) {
      // Otra ejecución se ha colado entre medias: el barrido queda parado
      if (!(error instanceof SimulationAlreadyRunningError)) {
        throw error;
      }
      this.logger.warn(`Sweep ${run.sweepId} stopped: another run is active`);
    }
  }
}
