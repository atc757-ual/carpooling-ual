import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DailySimulationDay } from '../src/modules/simulation/entities/daily-simulation-day.entity';
import { DailySimulationTrip } from '../src/modules/simulation/entities/daily-simulation-trip.entity';
import { FakeSimulationRunner } from '../src/modules/simulation/runner/fake-simulation-runner';
import { SIMULATION_RUNNER } from '../src/modules/simulation/runner/simulation-runner';
import { WEATHER_SOURCE } from '../src/modules/simulation/daily/weather/weather-source';
import { lockPlatformSettings } from './support/platform-settings-lock';
import { registerUser } from './support/accounts';
import { deleteTestUsers } from './support/cleanup';

const EMAIL_PREFIX = 'daily-simulation-api-e2e-';
const PASSWORD = 'secret-password';
// Fechas fuera del curso: nunca las simula el relleno de días
const DATES = ['2000-01-03', '2000-01-04'];

interface DayBody {
  '@type': string;
  href: string;
  date: string;
  attendance: { isAssumption: boolean };
}

describe('Daily simulation API (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let adminToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SIMULATION_RUNNER)
      .useValue(new FakeSimulationRunner(1))
      // Nunca se llama a AEMET en los tests
      .overrideProvider(WEATHER_SOURCE)
      .useValue({ isAvailable: false, getDay: () => Promise.resolve(null) })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    adminToken = await tokenFor('admin', true);
    await dataSource.getRepository(DailySimulationDay).insert(
      DATES.map((date) => ({
        date,
        seed: Number(date.replaceAll('-', '')),
        dayType: 'teaching' as const,
        factors: {
          attendance: { value: 0.9, source: null, isAssumption: true },
          note: null,
        },
        calendarVersion: 'test',
        scenarioCode: 'S1',
        settings: { delayThresholdMin: 5, maxSeatsPerRequest: 1 },
        status: 'no_weather' as const,
      })),
    );
    await dataSource.getRepository(DailySimulationTrip).insert(
      [495, 480].map((plannedDepartureMin) => ({
        date: DATES[0],
        driverAgentId: `d-${plannedDepartureMin}`,
        passengerAgentIds: ['p-1'],
        originTown: 'Níjar',
        leg: 'to-campus' as const,
        plannedDepartureMin,
        plannedArrivalMin: plannedDepartureMin + 20,
        offeredSeats: 3,
        occupiedSeats: 1,
        outcome: 'partial' as const,
      })),
    );
  });

  afterEach(async () => {
    await dataSource.query(
      'DELETE FROM daily_simulation_days WHERE date = ANY($1)',
      [DATES],
    );
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
  });

  afterAll(async () => {
    await app.close();
  });

  async function tokenFor(name: string, isAdmin = false): Promise<string> {
    const email = `${EMAIL_PREFIX}${name}@ual.es`;
    const id = await registerUser(app, {
      name,
      email,
      password: PASSWORD,
      profiles: ['passenger'],
    });
    if (isAdmin) {
      await dataSource.query(
        'INSERT INTO admin_profiles (user_id) VALUES ($1)',
        [id],
      );
    }
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return (response.body as { accessToken: string }).accessToken;
  }

  const get = (path: string, token = adminToken) =>
    request(app.getHttpServer())
      .get(`/api/admin/daily-simulation${path}`)
      .set('Authorization', `Bearer ${token}`);

  it('is only for admins', async () => {
    const passengerToken = await tokenFor('passenger');

    await get('/days', passengerToken).expect(403);
  });

  it('lists the days, the most recent first, with pagination', async () => {
    const response = await get('/days?limit=1').expect(200);

    const [day] = response.body as DayBody[];
    expect(Number(response.headers['x-total-count'])).toBeGreaterThanOrEqual(2);
    expect(response.headers['x-result-count']).toBe('1');
    expect(day['@type']).toBe('DailySimulationDay');
  });

  it('gives a day with its profile, and its trips by departure', async () => {
    const day = await get(`/days/${DATES[0]}`).expect(200);
    const trips = await get(`/days/${DATES[0]}/trips`).expect(200);

    expect(day.body as DayBody).toMatchObject({
      href: `/api/admin/daily-simulation/days/${DATES[0]}`,
      attendance: { isAssumption: true },
    });
    expect(
      (trips.body as { plannedDepartureMin: number }[]).map(
        (trip) => trip.plannedDepartureMin,
      ),
    ).toEqual([480, 495]);
  });

  it('answers 404 for a day not simulated and 400 for a wrong date', async () => {
    const missing = await get('/days/2000-01-05').expect(404);
    await get('/days/2000-02-30').expect(400);

    expect((missing.body as { code: string }).code).toBe(
      'DAILY_SIMULATION_DAY_NOT_FOUND',
    );
  });

  // Con el candado de los ajustes: no borra el día que simula a la vez
  // daily-simulation.e2e-spec
  it('clears the history with its trips', async () => {
    const releaseSettings = await lockPlatformSettings(dataSource);
    try {
      await request(app.getHttpServer())
        .delete('/api/admin/daily-simulation/days')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);

      expect(await dataSource.getRepository(DailySimulationDay).count()).toBe(
        0,
      );
      expect(await dataSource.getRepository(DailySimulationTrip).count()).toBe(
        0,
      );
    } finally {
      await releaseSettings();
    }
  });

  it('lets the admin turn on the daily simulation and pick S1 to S5', async () => {
    const releaseSettings = await lockPlatformSettings(dataSource);
    try {
      const patch = (body: object) =>
        request(app.getHttpServer())
          .patch('/api/admin/settings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send(body);

      const changed = await patch({
        dailySimulation: true,
        dailySimulationScenario: 'S3',
      }).expect(200);
      await patch({ dailySimulationScenario: 'S0' }).expect(400);

      expect(changed.body).toMatchObject({
        dailySimulation: true,
        dailySimulationScenario: 'S3',
      });
    } finally {
      await releaseSettings();
    }
  });
});
