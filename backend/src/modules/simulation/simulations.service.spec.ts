import type { DataSource, EntityManager, Repository } from 'typeorm';
import type { EventsService } from '../../events/events.service';
import type { DigitalTwinSnapshotService } from '../digital-twin/digital-twin-snapshot.service';
import type { Scenario } from './entities/scenario.entity';
import type { SimulationResult } from './entities/simulation-result.entity';
import type { SimulationRun } from './entities/simulation-run.entity';
import type { SimulationRunner } from './runner/simulation-runner';
import { SimulationsService } from './simulations.service';

function scenario(code: string, overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: `id-${code}`,
    code,
    name: code,
    userCount: 1000,
    adoptionRate: 0.3,
    modalSplit: { own_car: 0.3, public_transport: 0.7 },
    timeWindowMin: 15,
    replicas: 30,
    parameters: {},
    ...overrides,
  } as Scenario;
}

const SCENARIOS: Record<string, Scenario> = {
  S0: scenario('S0', { adoptionRate: 0 }),
  S6: scenario('S6', {
    timeWindowMin: 30,
    parameters: { oneSidedWindow: true },
  }),
};

describe('SimulationsService.start', () => {
  function service(): { simulations: SimulationsService; saved: jest.Mock } {
    const saved = jest.fn((run: Partial<SimulationRun>) =>
      Promise.resolve({ ...run, id: 'run-1' }),
    );
    const manager = {
      create: (_: unknown, run: Partial<SimulationRun>) => run,
      save: saved,
    } as unknown as EntityManager;
    const dataSource = {
      transaction: (work: (manager: EntityManager) => Promise<unknown>) =>
        work(manager),
    } as unknown as DataSource;
    const simulations = new SimulationsService(
      dataSource,
      {
        findOneBy: ({ code }: { code: string }) =>
          Promise.resolve(SCENARIOS[code] ?? null),
      } as unknown as Repository<Scenario>,
      {
        findBy: jest.fn().mockResolvedValue([]),
      } as unknown as Repository<SimulationRun>,
      {} as Repository<SimulationResult>,
      {
        record: jest.fn().mockResolvedValue(undefined),
      } as unknown as EventsService,
      { start: jest.fn() } as unknown as SimulationRunner,
      {
        copyLiveTwin: () => ({ snapshot: null, summary: null }),
      } as unknown as DigitalTwinSnapshotService,
    );
    return { simulations, saved };
  }

  it('keeps the adjustments of a sweep variant for the next one', async () => {
    const { simulations, saved } = service();

    await simulations.start('admin', {
      scenarioCode: 'S6',
      baselineCode: 'S0',
      seed: 20261201,
      adjustments: { timeWindowMin: 60 },
      sweep: {
        id: 'sweep-1',
        plan: { parameter: 'adoptionRate', values: [0.39, 0.4] },
        variant: { parameter: 'adoptionRate', value: 0.39 },
      },
    });

    const [run] = saved.mock.lastCall as [SimulationRun];
    expect(run.scenarioConfig.adjustments).toEqual({ timeWindowMin: 60 });
    expect(run.scenarioConfig.scenario.timeWindowMin).toBe(60);
    expect(run.scenarioConfig.scenario.adoptionRate).toBe(0.39);
    expect(run.scenarioConfig.scenario.parameters).toMatchObject({
      oneSidedWindow: true,
    });
  });
});
