import type { DataSource, Repository } from 'typeorm';
import type { SettingsService } from '../../settings/settings.service';
import type { DailySimulationDay } from '../entities/daily-simulation-day.entity';
import type { DailySimulationTrip } from '../entities/daily-simulation-trip.entity';
import { DailySimulationDayNotFoundError } from '../errors/daily-simulation-day-not-found.error';
import type { Scenario } from '../entities/scenario.entity';
import type { SimulatedTripRecord } from '../engine/trip-log';
import type { DailyJob, DailyOutput } from './daily-day';
import { DailySimulationService } from './daily-simulation.service';

const NOW = new Date('2026-12-10T10:00:00Z');
const SETTINGS = {
  multiDayPublishing: false,
  delayThresholdMin: 5,
  maxSeatsPerRequest: 1,
  externalMailDelivery: false,
  externalMailRecipients: [],
  dailySimulation: true,
  dailySimulationScenario: 'S1',
  dailySimulationTimeWindowMin: 0,
};

function scenarioRow(code: string, userCount = 100): Scenario {
  return {
    code,
    name: code,
    userCount,
    adoptionRate: code === 'S0' ? 0 : 0.3,
    modalSplit: { own_car: 0.4, public_transport: 0.6 },
    timeWindowMin: 15,
    parameters: {},
  } as unknown as Scenario;
}

function stateOf(
  date: string,
  status: DailySimulationDay['status'],
  updatedAt = NOW,
): Pick<DailySimulationDay, 'date' | 'status' | 'updatedAt'> {
  return { date, status, updatedAt };
}

const DONE_UNTIL_4TH = ['2026-12-02', '2026-12-03', '2026-12-04'].map((d) =>
  stateOf(d, 'ok'),
);

function outputWith(trips: number): DailyOutput {
  return {
    metrics: { replica: 1, seed: 1 } as DailyOutput['metrics'],
    trips: Array.from({ length: trips }, () => ({}) as SimulatedTripRecord),
    delays: { alerts: 0, left: 0, relocated: 0, stranded: 0 },
    unmatchedByReason: { no_seats: 0, out_of_window: 0, no_driver: 0 },
  };
}

describe('DailySimulationService', () => {
  let days: {
    find: jest.Mock;
    upsert: jest.Mock;
    update: jest.Mock;
    deleteAll: jest.Mock;
    findAndCount: jest.Mock;
    findOneBy: jest.Mock;
  };
  let manager: {
    delete: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  let settings: { get: jest.Mock };
  let runner: { runDaily: jest.Mock<Promise<DailyOutput>, [DailyJob]> };
  let trips: { findAndCount: jest.Mock };
  let weather: { isAvailable: boolean; getDay: jest.Mock };
  let service: DailySimulationService;

  beforeEach(() => {
    days = {
      find: jest.fn().mockResolvedValue(DONE_UNTIL_4TH),
      upsert: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue(undefined),
      deleteAll: jest.fn().mockResolvedValue(undefined),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      findOneBy: jest.fn().mockResolvedValue(null),
    };
    manager = {
      delete: jest.fn().mockResolvedValue(undefined),
      save: jest.fn().mockResolvedValue(undefined),
      create: jest.fn((_entity: unknown, row: object) => row),
      update: jest.fn().mockResolvedValue(undefined),
    };
    settings = { get: jest.fn().mockResolvedValue(SETTINGS) };
    trips = { findAndCount: jest.fn().mockResolvedValue([[], 0]) };
    weather = { isAvailable: false, getDay: jest.fn().mockResolvedValue(null) };
    runner = {
      runDaily: jest
        .fn<Promise<DailyOutput>, [DailyJob]>()
        .mockResolvedValue(outputWith(2)),
    };
    const dataSource = {
      transaction: (work: (m: typeof manager) => Promise<void>) =>
        work(manager),
    } as unknown as DataSource;
    const scenarios = {
      findBy: jest
        .fn()
        .mockResolvedValue([scenarioRow('S1', 150), scenarioRow('S0')]),
    } as unknown as Repository<Scenario>;
    service = new DailySimulationService(
      dataSource,
      days as unknown as Repository<DailySimulationDay>,
      trips as unknown as Repository<DailySimulationTrip>,
      scenarios,
      settings as unknown as SettingsService,
      runner,
      weather,
    );
  });

  const statusesSaved = (): string[] =>
    days.upsert.mock.calls.map(
      ([day]: [Partial<DailySimulationDay>]) => `${day.date} ${day.status}`,
    );

  it('fills the missing days until yesterday in Madrid, simulating only workdays', async () => {
    await expect(service.runMissingDays(NOW)).resolves.toBe(5);

    expect(statusesSaved()).toEqual([
      '2026-12-05 empty', // sábado
      '2026-12-06 empty', // domingo
      '2026-12-07 empty', // Día de la Constitución (trasladado)
      '2026-12-08 empty', // Inmaculada
      '2026-12-09 running',
    ]);
    expect(runner.runDaily).toHaveBeenCalledTimes(1);
    const [job] = runner.runDaily.mock.calls[0];
    expect(job).toMatchObject({
      profile: { date: '2026-12-09', seed: 20261209 },
      scenario: { code: 'S1', users: 150 },
      // La misma población que el escenario
      baseline: { code: 'S0', users: 150, adoptionRate: 0 },
      settings: { delayThresholdMin: 5, maxSeatsPerRequest: 1 },
      weather: null,
    });
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      '2026-12-09',
      expect.objectContaining({ status: 'no_weather' }),
    );
  });

  it('saves the trips of the day in chunks, after deleting old ones', async () => {
    days.find.mockResolvedValue([
      ...DONE_UNTIL_4TH,
      ...['05', '06', '07', '08'].map((d) => stateOf(`2026-12-${d}`, 'empty')),
    ]);
    runner.runDaily.mockResolvedValue(outputWith(1200));

    await service.runMissingDays(NOW);

    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), {
      date: '2026-12-09',
    });
    const [, rows, options] = manager.save.mock.calls[0] as [
      unknown,
      { date: string }[],
      { chunk: number },
    ];
    expect(rows).toHaveLength(1200);
    expect(rows[0].date).toBe('2026-12-09');
    expect(options).toEqual({ chunk: 500 });
  });

  it('runs once per date when two fills overlap', async () => {
    const [first, second] = await Promise.all([
      service.runMissingDays(NOW),
      service.runMissingDays(NOW),
    ]);

    expect([first, second]).toEqual([5, 0]);
    expect(runner.runDaily).toHaveBeenCalledTimes(1);
  });

  it('repeats failed days and days left running for more than an hour', async () => {
    const now = new Date('2026-12-05T10:00:00Z');
    const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    days.find.mockResolvedValue([
      stateOf('2026-12-02', 'failed'),
      stateOf('2026-12-03', 'running', twoHoursAgo),
      stateOf('2026-12-04', 'running', now),
    ]);

    await service.runMissingDays(now);

    expect(statusesSaved()).toEqual([
      '2026-12-02 running',
      '2026-12-03 running',
    ]);
  });

  it('stops when the switch is turned off in the middle', async () => {
    settings.get
      .mockResolvedValueOnce(SETTINGS)
      .mockResolvedValue({ ...SETTINGS, dailySimulation: false });

    await expect(service.runMissingDays(NOW)).resolves.toBe(1);
  });

  it('does nothing before the start date', async () => {
    await expect(
      service.runMissingDays(new Date('2026-12-02T10:00:00Z')),
    ).resolves.toBe(0);
    expect(days.find).not.toHaveBeenCalled();
  });

  it('marks the day as failed when the simulation fails', async () => {
    runner.runDaily.mockRejectedValue(new Error('boom'));

    await service.runMissingDays(NOW);

    expect(days.update).toHaveBeenCalledWith(
      '2026-12-09',
      expect.objectContaining({ status: 'failed' }),
    );
  });

  it('checks on start and every hour, until the module ends', async () => {
    settings.get.mockResolvedValue({ ...SETTINGS, dailySimulation: false });
    days.find.mockRejectedValueOnce(new Error('no database'));

    service.onApplicationBootstrap();
    await new Promise((resolve) => setImmediate(resolve));
    service.onModuleDestroy();

    expect(days.find).toHaveBeenCalledTimes(1);
  });

  describe('weather', () => {
    const RAINY = { precipitationMm: 3.2, maxTempC: 18, isRainy: true };
    const sixHoursAndAMinute = 6 * 60 * 60 * 1000 + 60_000;

    it('simulates with the observed weather and keeps the raw answer', async () => {
      weather.getDay.mockResolvedValue({
        weather: RAINY,
        raw: { prec: '3,2' },
      });

      await service.runMissingDays(NOW);

      expect(runner.runDaily.mock.calls[0][0].weather).toEqual(RAINY);
      expect(manager.update).toHaveBeenCalledWith(
        expect.anything(),
        '2026-12-09',
        expect.objectContaining({
          status: 'ok',
          weather: RAINY,
          aemetRaw: { prec: '3,2' },
        }),
      );
    });

    it('retries a day without weather after six hours, marked as a rerun', async () => {
      weather.isAvailable = true;
      const now = new Date('2026-12-04T10:00:00Z');
      const old = new Date(now.getTime() - sixHoursAndAMinute);
      days.find.mockResolvedValue([
        stateOf('2026-12-02', 'no_weather', old),
        stateOf('2026-12-03', 'no_weather'),
      ]);

      await service.runMissingDays(now);

      const reruns = days.upsert.mock.calls.map(
        ([day]: [Partial<DailySimulationDay>]) => [day.date, day.isRerun],
      );
      expect(reruns).toEqual([['2026-12-02', true]]);
    });

    it('does not retry days without weather when there is no key', async () => {
      const old = new Date(NOW.getTime() - sixHoursAndAMinute);
      days.find.mockResolvedValue([stateOf('2026-12-02', 'no_weather', old)]);

      await expect(
        service.runMissingDays(new Date('2026-12-03T10:00:00Z')),
      ).resolves.toBe(0);
    });
  });

  it('simulates with its own time window and keeps the one used', async () => {
    settings.get.mockResolvedValue({
      ...SETTINGS,
      dailySimulationTimeWindowMin: 25,
    });

    await service.runMissingDays(NOW);

    expect(runner.runDaily.mock.calls[0][0].scenario.timeWindowMin).toBe(25);
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      '2026-12-09',
      expect.objectContaining({
        settings: expect.objectContaining({ timeWindowMin: 25 }) as unknown,
      }),
    );
  });

  it('keeps the window of the scenario without its own', async () => {
    await service.runMissingDays(NOW);

    expect(runner.runDaily.mock.calls[0][0].scenario.timeWindowMin).toBe(15);
  });

  it('tells its listeners about new days, even when one fails', async () => {
    const failing = jest.fn().mockRejectedValue(new Error('boom'));
    const listener = jest.fn().mockResolvedValue(undefined);
    service.onDaysSimulated(failing);
    service.onDaysSimulated(listener);

    await service.runMissingDays(NOW);
    days.find.mockResolvedValue([]);
    await service.runMissingDays(new Date('2026-12-02T10:00:00Z'));

    expect(failing).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('clears the synthetic history', async () => {
    await service.clearHistory();

    expect(days.deleteAll).toHaveBeenCalled();
  });

  it('lists the days, the most recent first', async () => {
    await service.listDays({ offset: 20, limit: 10 });

    expect(days.findAndCount).toHaveBeenCalledWith({
      order: { date: 'DESC' },
      skip: 20,
      take: 10,
    });
  });

  it('lists the trips of an existing day by departure', async () => {
    days.findOneBy.mockResolvedValue({ date: '2026-12-09' });

    await service.listTrips('2026-12-09', { offset: 0, limit: 20 });

    expect(trips.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { date: '2026-12-09' },
        order: { plannedDepartureMin: 'ASC', id: 'ASC' },
      }),
    );
  });

  it('fails for a day that was not simulated', async () => {
    await expect(
      service.listTrips('2026-12-01', { offset: 0, limit: 20 }),
    ).rejects.toThrow(DailySimulationDayNotFoundError);
  });
});
