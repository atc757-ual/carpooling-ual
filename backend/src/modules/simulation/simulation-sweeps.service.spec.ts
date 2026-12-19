import type { Repository } from 'typeorm';
import type { SimulationResult } from './entities/simulation-result.entity';
import type { SimulationRun } from './entities/simulation-run.entity';
import type { SimulationRunStatus } from './simulation-run-status';
import {
  SimulationSweepsService,
  sweepStatus,
  withoutSwept,
} from './simulation-sweeps.service';
import type { SimulationsService } from './simulations.service';

const plan = { parameter: 'ownCarShare' as const, values: [0.2, 0.3, 0.5] };
const runs = (...statuses: SimulationRunStatus[]): SimulationRun[] =>
  statuses.map((status) => ({ status }) as SimulationRun);

describe('sweepStatus', () => {
  it('is running while the last variant is queued or running', () => {
    expect(sweepStatus(plan, runs('queued'))).toBe('running');
    expect(sweepStatus(plan, runs('finished', 'running'))).toBe('running');
  });

  it('is finished when every variant has finished', () => {
    expect(sweepStatus(plan, runs('finished', 'finished', 'finished'))).toBe(
      'finished',
    );
  });

  it('is stopped when a variant fails or is cancelled', () => {
    expect(sweepStatus(plan, runs('finished', 'failed'))).toBe('stopped');
    expect(sweepStatus(plan, runs('cancelled'))).toBe('stopped');
  });

  it('is stopped when the next variant could not start', () => {
    expect(sweepStatus(plan, runs('finished'))).toBe('stopped');
    expect(sweepStatus(plan, [])).toBe('stopped');
  });
});

describe('SimulationSweepsService.get', () => {
  const detourPlan = { parameter: 'detourWeight' as const, values: [0.6, 0.7] };
  const sweepRun = (id: string, status: SimulationRunStatus) =>
    ({ id, status, scenarioConfig: { sweep: detourPlan } }) as SimulationRun;
  // Diez réplicas por ejecución: con 0,7, dos vehículos menos en cada una
  const rows = ['current', 'proposed'].flatMap((runId) =>
    Array.from({ length: 10 }, (_, index) => ({
      runId,
      seed: index,
      vehicleCount: runId === 'current' ? 40 : 38 - (index % 2),
      coveredRequestsRate: 0.75,
    })),
  );

  function service(runsFound: SimulationRun[]): {
    sweeps: SimulationSweepsService;
    findResults: jest.Mock;
  } {
    const findResults = jest.fn().mockResolvedValue(rows);
    const sweeps = new SimulationSweepsService(
      { onRunEnded: jest.fn() } as unknown as SimulationsService,
      {
        find: jest.fn().mockResolvedValue(runsFound),
      } as unknown as Repository<SimulationRun>,
      { find: findResults } as unknown as Repository<SimulationResult>,
    );
    return { sweeps, findResults };
  }

  it('judges each value against the first one once both have finished (reward filter)', async () => {
    const { sweeps } = service([
      sweepRun('current', 'finished'),
      sweepRun('proposed', 'finished'),
    ]);

    const sweep = await sweeps.get('sweep-1');

    expect(sweep.verdicts[0]).toBeNull();
    expect(sweep.verdicts[1]).toMatchObject({
      isAccepted: true,
      reason: 'better',
      replicas: 10,
      requestsCoveredPct: 75,
    });
  });

  it('gives no verdict while a value is still running', async () => {
    const { sweeps, findResults } = service([
      sweepRun('current', 'finished'),
      sweepRun('proposed', 'running'),
    ]);

    const sweep = await sweeps.get('sweep-1');

    expect(sweep.verdicts).toEqual([null, null]);
    expect(findResults).not.toHaveBeenCalled();
  });
});

describe('SimulationSweepsService with adjusted assumptions', () => {
  const adoptionPlan = {
    parameter: 'adoptionRate' as const,
    values: [0.37, 0.38],
  };

  function service(): {
    sweeps: SimulationSweepsService;
    start: jest.Mock;
    endRun: (run: SimulationRun) => Promise<void>;
  } {
    let onEnded: (run: SimulationRun) => Promise<void> = () =>
      Promise.resolve();
    const start = jest.fn().mockResolvedValue({});
    const simulations = {
      start,
      onRunEnded: (listener: (run: SimulationRun) => Promise<void>) => {
        onEnded = listener;
      },
    } as unknown as SimulationsService;
    const firstRun = {
      id: 'r1',
      status: 'queued',
      scenarioConfig: { sweep: adoptionPlan },
    } as SimulationRun;
    const sweeps = new SimulationSweepsService(
      simulations,
      {
        find: jest.fn().mockResolvedValue([firstRun]),
        countBy: jest.fn().mockResolvedValue(1),
      } as unknown as Repository<SimulationRun>,
      { find: jest.fn() } as unknown as Repository<SimulationResult>,
    );
    return { sweeps, start, endRun: (run) => onEnded(run) };
  }

  it('runs every value with the same adjustments, without the one it varies', async () => {
    const { sweeps, start, endRun } = service();

    await sweeps.start('admin', {
      scenarioCode: 'S6',
      baselineCode: 'S0',
      seed: 20261201,
      replicas: 30,
      parameter: 'adoptionRate',
      values: adoptionPlan.values,
      adjustments: { timeWindowMin: 60, adoptionRate: 0.5 },
    });
    expect(start).toHaveBeenLastCalledWith(
      'admin',
      expect.objectContaining({ adjustments: { timeWindowMin: 60 } }),
    );

    await endRun({
      sweepId: 'sweep',
      status: 'finished',
      requestedBy: 'admin',
      replicas: 30,
      seed: 20261201,
      scenarioConfig: {
        scenario: { code: 'S6' },
        baseline: { code: 'S0' },
        sweep: adoptionPlan,
        adjustments: { timeWindowMin: 60 },
      },
    } as unknown as SimulationRun);
    const [, next] = start.mock.lastCall as [
      string,
      { adjustments?: unknown; sweep?: { variant: unknown } },
    ];
    expect(next.adjustments).toEqual({ timeWindowMin: 60 });
    expect(next.sweep?.variant).toEqual({
      parameter: 'adoptionRate',
      value: 0.38,
    });
  });
});

describe('withoutSwept', () => {
  it('drops only the adjustment of the swept assumption', () => {
    expect(withoutSwept(undefined, 'adoptionRate')).toBeUndefined();
    expect(
      withoutSwept({ timeWindowMin: 60, adoptionRate: 0.5 }, 'adoptionRate'),
    ).toEqual({ timeWindowMin: 60 });
    expect(withoutSwept({ timeWindowMin: 60 }, 'ownCarShare')).toEqual({
      timeWindowMin: 60,
    });
    expect(withoutSwept({ adoptionRate: 0.5 }, 'adoptionRate')).toBeUndefined();
  });
});
