import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { TwinSuggestion } from '../src/modules/digital-twin/suggestions/twin-suggestion.entity';
import { DailyEvidenceService } from '../src/modules/simulation/daily/daily-evidence.service';
import { WEATHER_SOURCE } from '../src/modules/simulation/daily/weather/weather-source';
import { DailySimulationDay } from '../src/modules/simulation/entities/daily-simulation-day.entity';
import { DailySimulationTrip } from '../src/modules/simulation/entities/daily-simulation-trip.entity';
import { FakeSimulationRunner } from '../src/modules/simulation/runner/fake-simulation-runner';
import { SIMULATION_RUNNER } from '../src/modules/simulation/runner/simulation-runner';
import { registerUser } from './support/accounts';
import { deleteTestUsers } from './support/cleanup';
import { lockPlatformSettings } from './support/platform-settings-lock';

const EMAIL_PREFIX = 'twin-suggestions-e2e-';
const PASSWORD = 'secret-password';
// Fechas que el relleno nunca simula y que van después de cualquier día real
const DATES = ['2099-01-05', '2099-01-06'];

describe('Twin suggestions (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let adminToken: string;
  let releaseSettings: () => Promise<void>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SIMULATION_RUNNER)
      .useValue(new FakeSimulationRunner(1))
      .overrideProvider(WEATHER_SOURCE)
      .useValue({ isAvailable: false, getDay: () => Promise.resolve(null) })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    // Las sugerencias cambian los ajustes y como mucho hay una pendiente por
    // regla: el candado de los ajustes los deja como la migración
    releaseSettings = await lockPlatformSettings(dataSource);
    await dataSource.query('DELETE FROM twin_suggestions');
    adminToken = await tokenFor('admin', true);
  });

  afterEach(async () => {
    await dataSource.query('DELETE FROM twin_suggestions');
    await dataSource.query(
      'DELETE FROM daily_simulation_days WHERE date = ANY($1)',
      [DATES],
    );
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
    await releaseSettings();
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

  const api = (method: 'get' | 'post', path: string, token = adminToken) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${token}`);

  async function pending(
    rule: 'delay_threshold' | 'time_window',
  ): Promise<string> {
    const [suggestion] = await dataSource.getRepository(TwinSuggestion).save([
      {
        rule,
        target: rule === 'delay_threshold' ? 'platform' : 'simulation',
        settingName:
          rule === 'delay_threshold'
            ? 'delayThresholdMin'
            : 'dailySimulationTimeWindowMin',
        currentValue: rule === 'delay_threshold' ? 5 : 15,
        proposedValue: rule === 'delay_threshold' ? 7 : 25,
        evidence: { days: DATES, figures: {}, text: 'test' },
      } as const,
    ]);
    return suggestion.id;
  }

  it('accepts a suggestion: changes the real setting and records the event', async () => {
    const id = await pending('delay_threshold');

    const accepted = await api(
      'post',
      `/admin/twin-suggestions/${id}/accept`,
    ).expect(200);
    const settings = await api('get', '/admin/settings').expect(200);
    const events = await dataSource.query<{ type: string }[]>(
      'SELECT type FROM events WHERE source_entity_id = $1',
      [id],
    );

    expect(accepted.body).toMatchObject({
      status: 'accepted',
      proposedValue: 7,
    });
    expect(
      (settings.body as { delayThresholdMin: number }).delayThresholdMin,
    ).toBe(7);
    expect(events.map((event) => event.type)).toEqual([
      'twin_suggestion.accepted',
    ]);
    const again = await api(
      'post',
      `/admin/twin-suggestions/${id}/accept`,
    ).expect(409);
    expect((again.body as { code: string }).code).toBe(
      'TWIN_SUGGESTION_NOT_PENDING',
    );
    await dataSource.query('DELETE FROM events WHERE source_entity_id = $1', [
      id,
    ]);
  });

  it('dismisses a suggestion without changing anything, and lists by status', async () => {
    const id = await pending('time_window');

    await api('post', `/admin/twin-suggestions/${id}/dismiss`).expect(200);
    const settings = await api('get', '/admin/settings').expect(200);
    const dismissed = await api(
      'get',
      '/admin/twin-suggestions?status=dismissed',
    ).expect(200);
    await api('get', '/admin/twin-suggestions?status=pending').expect(200, []);

    expect(
      (settings.body as { dailySimulationTimeWindowMin: number })
        .dailySimulationTimeWindowMin,
    ).toBe(0);
    expect(dismissed.headers['x-total-count']).toBe('1');
    await dataSource.query('DELETE FROM events WHERE source_entity_id = $1', [
      id,
    ]);
  });

  it('is only for admins, and answers 404 for an unknown suggestion', async () => {
    const passengerToken = await tokenFor('passenger');

    await api('get', '/admin/twin-suggestions', passengerToken).expect(403);
    const missing = await api(
      'post',
      '/admin/twin-suggestions/00000000-0000-4000-8000-000000000000/accept',
    ).expect(404);
    expect((missing.body as { code: string }).code).toBe(
      'TWIN_SUGGESTION_NOT_FOUND',
    );
  });

  it('sums the waits of each simulated day for the rules', async () => {
    await dataSource.getRepository(DailySimulationDay).insert(
      DATES.map((date) => ({
        date,
        seed: 1,
        dayType: 'teaching' as const,
        factors: {
          attendance: { value: 1, source: null, isAssumption: true },
          note: null,
        },
        calendarVersion: 'test',
        scenarioCode: 'S1',
        settings: {
          delayThresholdMin: 5,
          maxSeatsPerRequest: 1,
          timeWindowMin: 15,
        },
        status: 'no_weather' as const,
        delays: { alerts: 4, left: 1, relocated: 1, stranded: 0 },
      })),
    );
    // 2 pasajeros con 4 min (casi el umbral), 1 con 1 min y 3 sin retraso
    await dataSource.getRepository(DailySimulationTrip).insert(
      [
        { delayMin: 4, occupiedSeats: 2 },
        { delayMin: 1, occupiedSeats: 1 },
        { delayMin: 0, occupiedSeats: 3 },
      ].map((trip, index) => ({
        date: DATES[1],
        driverAgentId: `d-${index}`,
        passengerAgentIds: [],
        originTown: 'Níjar',
        leg: 'to-campus' as const,
        plannedDepartureMin: 480,
        plannedArrivalMin: 500,
        offeredSeats: 3,
        outcome: 'partial' as const,
        ...trip,
      })),
    );

    const [latest, previous] = await app
      .get(DailyEvidenceService)
      .recentDays(2);

    expect(latest).toMatchObject({
      date: DATES[1],
      delayThresholdMin: 5,
      timeWindowMin: 15,
      alerts: 4,
      left: 1,
      delayedPassengers: 3,
      nearThresholdPassengers: 2,
    });
    expect(previous).toMatchObject({ date: DATES[0], delayedPassengers: 0 });
  });
});
