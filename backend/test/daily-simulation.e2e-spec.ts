import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types';
import { DataSource, QueryFailedError } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DailySimulationDay } from '../src/modules/simulation/entities/daily-simulation-day.entity';
import { DailySimulationTrip } from '../src/modules/simulation/entities/daily-simulation-trip.entity';
import { FakeSimulationRunner } from '../src/modules/simulation/runner/fake-simulation-runner';
import { SIMULATION_RUNNER } from '../src/modules/simulation/runner/simulation-runner';

// Una fecha fuera del curso: nunca la simula el relleno de días
const TEST_DATE = '2000-01-03';

function dayAt(date: string): Partial<DailySimulationDay> {
  return {
    date,
    seed: Number(date.replaceAll('-', '')),
    dayType: 'teaching',
    factors: {
      attendance: { value: 0.9, source: null, isAssumption: true },
      note: null,
    },
    calendarVersion: 'test',
    scenarioCode: 'S1',
    settings: { delayThresholdMin: 5, maxSeatsPerRequest: 1 },
    status: 'no_weather',
  };
}

function tripAt(date: string, driver: string): Partial<DailySimulationTrip> {
  return {
    date,
    driverAgentId: driver,
    passengerAgentIds: ['p-1', 'p-2'],
    originTown: 'Roquetas de Mar',
    leg: 'to-campus',
    plannedDepartureMin: 480,
    plannedArrivalMin: 505,
    offeredSeats: 3,
    occupiedSeats: 2,
    outcome: 'partial',
  };
}

describe('Daily simulation tables (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SIMULATION_RUNNER)
      .useValue(new FakeSimulationRunner(1))
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterEach(async () => {
    await dataSource.query(
      'DELETE FROM daily_simulation_days WHERE date = $1',
      [TEST_DATE],
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps one row per date and deletes its trips with it', async () => {
    const days = dataSource.getRepository(DailySimulationDay);
    const trips = dataSource.getRepository(DailySimulationTrip);
    await days.insert(dayAt(TEST_DATE));
    await trips.insert([tripAt(TEST_DATE, 'd-1'), tripAt(TEST_DATE, 'd-2')]);

    const saved = await days.findOneByOrFail({ date: TEST_DATE });
    expect(saved).toMatchObject({
      seed: 20000103,
      isRerun: false,
      summary: null,
    });
    expect(await trips.countBy({ date: TEST_DATE })).toBe(2);
    await expect(days.insert(dayAt(TEST_DATE))).rejects.toThrow(
      QueryFailedError,
    );

    await days.delete({ date: TEST_DATE });
    expect(await trips.countBy({ date: TEST_DATE })).toBe(0);
  });

  it('rejects more passengers than seats', async () => {
    await dataSource.getRepository(DailySimulationDay).insert(dayAt(TEST_DATE));

    await expect(
      dataSource
        .getRepository(DailySimulationTrip)
        .insert({ ...tripAt(TEST_DATE, 'd-1'), occupiedSeats: 4 }),
    ).rejects.toThrow(QueryFailedError);
  });
});
