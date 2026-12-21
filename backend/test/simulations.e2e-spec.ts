import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { FakeSimulationRunner } from '../src/modules/simulation/runner/fake-simulation-runner';
import { SIMULATION_RUNNER } from '../src/modules/simulation/runner/simulation-runner';
import { deleteTestUsers } from './support/cleanup';
import { registerUser } from './support/accounts';

// Simulación de escenarios desde el panel (RF-15 a RF-20) de punta a punta,
// con el motor falso a una réplica cada 20 ms. Los usuarios llevan el prefijo
// EMAIL_PREFIX y se borran con sus ejecuciones y eventos
const EMAIL_PREFIX = 'simulations-e2e-';
const PASSWORD = 'secret-password';
const TICK_MS = 20;
// Escenarios propios del test: el CI no carga el seed. Códigos que el seed
// no usa; se borran al terminar
const SCENARIO = 'S91';
const BASELINE = 'S90';
const PAIR = { scenario: SCENARIO, baselineScenario: BASELINE };

interface RunBody {
  id: string;
  href: string;
  status: string;
  progress: number;
  scenarioConfig: {
    scenario: { name: string; users: number; parameters: object };
    baseline: { users: number; adoptionRate: number; parameters: object };
  };
  adjustments: Record<string, number> | null;
  criterionMet: boolean | null;
  snapshotAt: string;
  twinSummary: { takenAt: string; openTrips: number } | null;
}

describe('Simulations API (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let adminToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SIMULATION_RUNNER)
      .useValue(new FakeSimulationRunner(TICK_MS))
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    await dataSource.query(
      'INSERT INTO scenarios (code, name, user_count, adoption_rate, modal_split, time_window_min) VALUES ($1, $2, 200, 0, $3, 15), ($4, $5, 1000, 0.3, $3, 15)',
      [BASELINE, 'Test base', '{"own_car": 0.3}', SCENARIO, 'Test carpooling'],
    );
  });

  beforeEach(async () => {
    adminToken = await tokenFor('admin', true);
  });

  afterEach(async () => {
    await dataSource.query(
      `UPDATE simulation_runs SET status = 'cancelled'
        WHERE status IN ('queued', 'running')`,
    );
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
  });

  afterAll(async () => {
    await dataSource.query('DELETE FROM scenarios WHERE code IN ($1, $2)', [
      BASELINE,
      SCENARIO,
    ]);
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

  function api(
    method: 'get' | 'post',
    path: string,
    token = adminToken,
  ): request.Test {
    return request(app.getHttpServer())
      [method](`/api/admin/simulations${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  // Si la ejecución aún guarda la copia del gemelo vivo (no sale en la API)
  async function hasTwinCopy(id: string): Promise<boolean> {
    const [row]: { hasCopy: boolean }[] = await dataSource.query(
      `SELECT twin_snapshot IS NOT NULL AS "hasCopy" FROM simulation_runs
      WHERE id = $1`,
      [id],
    );
    return row.hasCopy;
  }

  async function waitForStatus(id: string, status: string): Promise<RunBody> {
    for (let attempt = 0; attempt < 100; attempt++) {
      const response = await api('get', `/${id}`).expect(200);
      const body = response.body as RunBody;
      if (body.status === status) {
        return body;
      }
      await new Promise((resolve) => setTimeout(resolve, TICK_MS));
    }
    throw new Error(`The run ${id} never reached ${status}`);
  }

  it('rejects users without the admin profile (403)', async () => {
    const token = await tokenFor('passenger');
    const id = '0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90';
    await api('get', '/scenarios', token).expect(403);
    await api('get', '', token).expect(403);
    await api('post', '', token)
      .send({ ...PAIR, seed: 1 })
      .expect(403);
    await api('get', `/${id}`, token).expect(403);
    await api('get', `/${id}/results`, token).expect(403);
    await api('get', `/${id}/results.csv`, token).expect(403);
    await api('post', `/${id}/cancel`, token).expect(403);
  });

  it('lists the predefined scenarios with their configuration (RF-16)', async () => {
    const response = await api('get', '/scenarios').expect(200);
    const scenarios = response.body as { code: string; users: number }[];
    const own = scenarios.filter((s) => [BASELINE, SCENARIO].includes(s.code));
    expect(own).toEqual([
      expect.objectContaining({ code: BASELINE, users: 200 }),
      expect.objectContaining({ code: SCENARIO, users: 1000 }),
    ]);
  });

  // El CI no carga el seed: si están, los ha creado la migración
  it('ships the scenarios S0-S5 with the migrations, without the seed', async () => {
    const response = await api('get', '/scenarios').expect(200);
    const scenarios = response.body as { code: string; users: number }[];
    const reference = scenarios.filter(({ code }) => /^S[0-5]$/.test(code));

    expect(reference.map(({ code }) => code).sort()).toEqual([
      'S0',
      'S1',
      'S2',
      'S3',
      'S4',
      'S5',
    ]);
    // Calibrados con los datos de la UAL: 15 825 estudiantes, S2 × 1,5
    expect(reference.find(({ code }) => code === 'S1')?.users).toBe(15825);
    expect(reference.find(({ code }) => code === 'S2')?.users).toBe(23738);
  });

  it('answers 404 for an unknown scenario code', async () => {
    const response = await api('post', '')
      .send({ scenario: 'S99', seed: 1 })
      .expect(404);
    expect((response.body as { code: string }).code).toBe('SCENARIO_NOT_FOUND');
  });

  it('runs a scenario to the end and serves its results and CSV', async () => {
    const created = await api('post', '')
      .send({ ...PAIR, replicas: 3, seed: 7 })
      .expect(201);
    const run = created.body as RunBody;
    expect(created.headers.location).toBe(run.href);
    expect(run.scenarioConfig.scenario.name).toBe('Test carpooling');
    // La base tiene 200 usuarios: se compara con los 1 000 del escenario
    expect(run.scenarioConfig.scenario.users).toBe(1000);
    expect(run.scenarioConfig.baseline).toMatchObject({
      users: 1000,
      adoptionRate: 0,
    });

    const finished = await waitForStatus(run.id, 'finished');
    expect(finished.progress).toBe(3);
    expect(typeof finished.criterionMet).toBe('boolean');
    // Partió de la copia del gemelo vivo: al terminar se borra y queda su
    // resumen
    expect(finished.twinSummary?.takenAt).toBe(finished.snapshotAt);
    expect(finished.twinSummary?.openTrips).toEqual(expect.any(Number));
    expect(finished).not.toHaveProperty('twinSnapshot');
    expect(await hasTwinCopy(run.id)).toBe(false);

    const results = await api('get', `/${run.id}/results`).expect(200);
    const body = results.body as {
      replicas: number;
      summary: { vehiclesAvoidedPct: { mean: number } };
      series: unknown[];
    };
    expect(body.replicas).toBe(3);
    expect(body.series.length).toBeGreaterThan(0);

    const csv = await api('get', `/${run.id}/results.csv`).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.trimEnd().split('\n')).toHaveLength(4);

    const list = await api('get', '?limit=1').expect(200);
    expect(list.headers['x-total-count']).toEqual(expect.any(String));
    expect((list.body as RunBody[])[0].id).toBe(run.id);

    const events: { type: string; payload: { adminId: string | null } }[] =
      await dataSource.query(
        `SELECT type, payload FROM events WHERE source_entity_id = $1
        ORDER BY occurred_at`,
        [run.id],
      );
    expect(events.map((e) => e.type)).toEqual([
      'simulation.requested',
      'simulation.finished',
    ]);
    expect(events[0].payload.adminId).toEqual(expect.any(String));
  });

  it('runs a scenario with some assumptions changed, without touching it', async () => {
    const created = await api('post', '')
      .send({
        ...PAIR,
        replicas: 1,
        seed: 7,
        // La adopción es la del escenario: no cuenta como ajuste
        adjustments: {
          users: 500,
          adoptionRate: 0.3,
          timeWindowMin: 30,
          driverShare: 0.5,
          baselineOccupancy: 1.97,
        },
      })
      .expect(201);
    const run = created.body as RunBody;
    expect(run.adjustments).toEqual({
      users: 500,
      timeWindowMin: 30,
      driverShare: 0.5,
      baselineOccupancy: 1.97,
    });
    // Solo reparte a quienes se apuntan: no llega a la base
    expect(run.scenarioConfig.scenario.parameters).toMatchObject({
      driverShare: 0.5,
    });
    expect(run.scenarioConfig.baseline.parameters).not.toHaveProperty(
      'driverShare',
    );
    // La ocupación sin la app es de la población: llega también a la base
    expect(run.scenarioConfig.baseline.parameters).toMatchObject({
      baselineOccupancy: 1.97,
    });
    expect(run.scenarioConfig.scenario.users).toBe(500);
    expect(run.scenarioConfig.baseline.users).toBe(500);
    await waitForStatus(run.id, 'finished');

    const scenarios = await api('get', '/scenarios').expect(200);
    const scenario = (
      scenarios.body as { code: string; users: number; timeWindowMin: number }[]
    ).find(({ code }) => code === SCENARIO);
    expect(scenario).toMatchObject({ users: 1000, timeWindowMin: 15 });
  });

  it('takes the adjusted staff shifts to the scenario and its baseline', async () => {
    const created = await api('post', '')
      .send({
        ...PAIR,
        replicas: 1,
        seed: 1,
        adjustments: { staffMorningShare: 0.7 },
      })
      .expect(201);

    const run = created.body as RunBody;
    expect(run.adjustments).toEqual({ staffMorningShare: 0.7 });
    for (const config of [
      run.scenarioConfig.scenario,
      run.scenarioConfig.baseline,
    ]) {
      expect(config.parameters).toMatchObject({ staffMorningShare: 0.7 });
    }
    await waitForStatus(run.id, 'finished');
  });

  it('rejects adjustments out of range or unknown (400)', async () => {
    for (const adjustments of [
      { users: 50 },
      { adoptionRate: 1.2 },
      { staffMorningShare: 0.72 },
      { driverShare: 0.33 },
      { baselineOccupancy: 2.5 },
      { modalSplit: { own_car: 1 } },
    ]) {
      await api('post', '')
        .send({ ...PAIR, seed: 1, adjustments })
        .expect(400);
    }
  });

  it('allows one run at a time and cancels it', async () => {
    const created = await api('post', '')
      .send({ ...PAIR, replicas: 100, seed: 1 })
      .expect(201);
    const run = created.body as RunBody;
    const busy = await api('post', '')
      .send({ ...PAIR, seed: 2 })
      .expect(409);
    expect((busy.body as { code: string }).code).toBe(
      'SIMULATION_ALREADY_RUNNING',
    );

    const notFinished = await api('get', `/${run.id}/results`).expect(409);
    expect((notFinished.body as { code: string }).code).toBe(
      'SIMULATION_NOT_FINISHED',
    );

    expect(await hasTwinCopy(run.id)).toBe(true);
    const cancelled = await api('post', `/${run.id}/cancel`).expect(200);
    expect((cancelled.body as RunBody).status).toBe('cancelled');
    expect(await hasTwinCopy(run.id)).toBe(false);

    const again = await api('post', `/${run.id}/cancel`).expect(409);
    expect((again.body as { code: string }).code).toBe(
      'INVALID_SIMULATION_TRANSITION',
    );
  });

  it('marks as failed a run without news from the engine', async () => {
    const created = await api('post', '')
      .send({ ...PAIR, replicas: 100, seed: 3 })
      .expect(201);
    const stale = created.body as RunBody;
    // El motor deja de dar noticias (como si se hubiera reiniciado el
    // servidor) y la última fue hace 2 minutos. Sin triggers en esta
    // transacción: set_updated_at pondría la hora actual
    await waitForStatus(stale.id, 'running');
    app.get<FakeSimulationRunner>(SIMULATION_RUNNER).cancel(stale.id);
    await dataSource.transaction(async (manager) => {
      await manager.query('SET LOCAL session_replication_role = replica');
      await manager.query(
        `UPDATE simulation_runs SET updated_at = now() - interval '2 minutes'
          WHERE id = $1`,
        [stale.id],
      );
    });
    // Basta con consultarla: el panel no deja lanzar otra mientras está en curso
    const failed = await api('get', `/${stale.id}`).expect(200);
    expect(failed.body).toMatchObject({
      status: 'failed',
      errorCode: 'RUNNER_LOST',
    });
  });

  it('validates the input and answers 404 for an unknown run', async () => {
    await api('post', '').send({ scenario: 'X9', seed: 1 }).expect(400);
    await api('post', '')
      .send({ ...PAIR, replicas: 101, seed: 1 })
      .expect(400);
    await api('post', '').send({ scenario: SCENARIO }).expect(400);
    const missing = await api(
      'get',
      '/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90',
    ).expect(404);
    expect((missing.body as { code: string }).code).toBe(
      'SIMULATION_NOT_FOUND',
    );
  });

  // Análisis de sensibilidad (capítulo 11): en esta misma suite porque lanza
  // ejecuciones, y el simulador solo atiende una a la vez (en otra suite, en
  // paralelo, chocarían)
  describe('sensitivity sweeps', () => {
    interface SweepBody {
      id: string;
      href: string;
      status: string;
      variants: {
        value: number;
        runId: string | null;
        status: string | null;
        vehiclesAvoidedPct: number | null;
        rejectsNull: boolean | null;
      }[];
    }

    function sweeps(
      method: 'get' | 'post',
      path: string,
      token = adminToken,
    ): request.Test {
      return request(app.getHttpServer())
        [method](`/api/admin/simulation-sweeps${path}`)
        .set('Authorization', `Bearer ${token}`);
    }

    async function waitForSweep(
      id: string,
      status: string,
    ): Promise<SweepBody> {
      for (let attempt = 0; attempt < 200; attempt++) {
        const body = (await sweeps('get', `/${id}`).expect(200))
          .body as SweepBody;
        if (body.status === status) {
          return body;
        }
        await new Promise((resolve) => setTimeout(resolve, TICK_MS));
      }
      throw new Error(`The sweep ${id} never reached ${status}`);
    }

    it('runs one variant after another and compares them', async () => {
      const created = await sweeps('post', '')
        .send({
          ...PAIR,
          replicas: 2,
          seed: 7,
          parameter: 'ownCarShare',
          values: [0.2, 0.5],
        })
        .expect(201);
      const sweep = created.body as SweepBody;
      expect(created.headers.location).toBe(sweep.href);
      expect(sweep.variants.map(({ value }) => value)).toEqual([0.2, 0.5]);
      expect(sweep.variants[1].runId).toBeNull();

      const finished = await waitForSweep(sweep.id, 'finished');
      expect(finished.variants.map(({ status }) => status)).toEqual([
        'finished',
        'finished',
      ]);
      expect(typeof finished.variants[0].vehiclesAvoidedPct).toBe('number');
      expect(typeof finished.variants[0].rejectsNull).toBe('boolean');

      // Cada variante es una ejecución normal con su configuración
      const second = await api('get', `/${finished.variants[1].runId}`).expect(
        200,
      );
      const { scenarioConfig } = second.body as {
        scenarioConfig: {
          scenario: { modalSplit: Record<string, number> };
          baseline: { modalSplit: Record<string, number> };
        };
      };
      expect(scenarioConfig.scenario.modalSplit.own_car).toBe(0.5);
      expect(scenarioConfig.baseline.modalSplit.own_car).toBe(0.5);

      const list = await sweeps('get', '?limit=1').expect(200);
      expect(list.headers['x-total-count']).toEqual(expect.any(String));
      expect((list.body as SweepBody[])[0].id).toBe(sweep.id);
    });

    it('stops when a variant is cancelled', async () => {
      const created = await sweeps('post', '')
        .send({
          ...PAIR,
          replicas: 50,
          seed: 3,
          parameter: 'adoptionRate',
          values: [0.2, 0.4],
        })
        .expect(201);
      const sweep = created.body as SweepBody;
      await api('post', `/${sweep.variants[0].runId}/cancel`).expect(200);

      const stopped = await waitForSweep(sweep.id, 'stopped');
      expect(stopped.variants[1].runId).toBeNull();
    });

    it('is only for admins, validates the input and answers 404', async () => {
      const token = await tokenFor('sweep-passenger');
      const id = '0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90';
      await sweeps('get', '', token).expect(403);
      await sweeps('get', `/${id}`, token).expect(403);
      const sweep = { ...PAIR, seed: 1, parameter: 'adoptionRate' };
      await sweeps('post', '', token)
        .send({ ...sweep, values: [0.2, 0.4] })
        .expect(403);
      await sweeps('post', '')
        .send({ ...sweep, values: [0.3] })
        .expect(400);
      await sweeps('post', '')
        .send({ ...sweep, parameter: 'speed', values: [0.2, 0.3] })
        .expect(400);
      await sweeps('post', '')
        .send({ ...sweep, values: [0.2, 1.5] })
        .expect(400);
      const missing = await sweeps('get', `/${id}`).expect(404);
      expect((missing.body as { code: string }).code).toBe(
        'SIMULATION_SWEEP_NOT_FOUND',
      );
    });
  });
});
