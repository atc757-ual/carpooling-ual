import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { registerUser } from './support/accounts';
import { deleteTestUsers } from './support/cleanup';
import { lockPlatformSettings } from './support/platform-settings-lock';

// Ajustes de la plataforma, de punta a punta: la app los lee y el
// administrador los cambia, con su auditoría. Los usuarios llevan el prefijo
// EMAIL_PREFIX; al acabar, el ajuste vuelve a como lo deja la migración
const EMAIL_PREFIX = 'settings-e2e-';
const PASSWORD = 'secret-password';

interface AdminSettingsBody {
  '@type': string;
  href: string;
  multiDayPublishing: boolean;
  delayThresholdMin: number;
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
}

describe('Platform settings (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  // Cada test, con los ajustes en exclusiva; al acabar, como la migración
  let releaseSettings: () => Promise<void>;

  beforeEach(async () => {
    releaseSettings = await lockPlatformSettings(dataSource);
  });

  afterEach(async () => {
    await releaseSettings();
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(
    name: string,
    isAdmin: boolean,
  ): Promise<{ id: string; token: string }> {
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
    return {
      id,
      token: (response.body as { accessToken: string }).accessToken,
    };
  }

  function api(
    method: 'get' | 'patch',
    path: string,
    token: string,
  ): request.Test {
    return request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  it('starts with multi-day publishing off, never changed', async () => {
    const admin = await login('ana', true);

    const read = await api('get', '/admin/settings', admin.token).expect(200);

    expect(read.body).toEqual({
      '@type': 'PlatformSettings',
      href: '/api/admin/settings',
      multiDayPublishing: false,
      maxSeatsPerRequest: 1,
      delayThresholdMin: 5,
      externalMailDelivery: false,
      // Depende del .env de quien ejecuta los tests (EXTERNAL_SMTP_*)
      externalMailAvailable: expect.any(Boolean) as unknown,
      externalMailRecipients: [],
      searchRangeControl: 'question',
      dailySimulation: false,
      dailySimulationScenario: 'S1',
      dailySimulationTimeWindowMin: 0,
      updatedAt: null,
      updatedBy: null,
    });
  });

  it('keeps the real emails off and changes their recipients', async () => {
    const admin = await login('ana', true);

    const off = await api('patch', '/admin/settings', admin.token)
      .send({ externalMailDelivery: false })
      .expect(200);
    expect(off.body).toMatchObject({ externalMailDelivery: false });
    await api('patch', '/admin/settings', admin.token)
      .send({ externalMailDelivery: 'yes' })
      .expect(400);
    const listed = await api('patch', '/admin/settings', admin.token)
      .send({ externalMailRecipients: ['Ana@Gmail.com', 'ana@gmail.com'] })
      .expect(200);
    expect(listed.body).toMatchObject({
      externalMailRecipients: ['ana@gmail.com'],
    });
    await api('patch', '/admin/settings', admin.token)
      .send({ externalMailRecipients: ['ana'] })
      .expect(400);
  });

  it('lets the admin change the delay threshold within its limits', async () => {
    const admin = await login('ana', true);
    const pia = await login('pia', false);

    const changed = await api('patch', '/admin/settings', admin.token)
      .send({ delayThresholdMin: 10 })
      .expect(200);
    expect((changed.body as AdminSettingsBody).delayThresholdMin).toBe(10);
    await Promise.all(
      [0, 31, 7.5].map((delayThresholdMin) =>
        api('patch', '/admin/settings', admin.token)
          .send({ delayThresholdMin })
          .expect(400),
      ),
    );
    // La app no lo necesita: no sale en sus ajustes
    const read = await api('get', '/settings', pia.token).expect(200);
    expect(read.body).not.toHaveProperty('delayThresholdMin');
  });

  // Una plaza por persona (03/12/2026); el panel puede subirlo hasta 4
  it('lets the admin change the seats per request within their limits', async () => {
    const admin = await login('ana', true);
    const pia = await login('pia', false);

    const changed = await api('patch', '/admin/settings', admin.token)
      .send({ maxSeatsPerRequest: 2 })
      .expect(200);
    expect(
      (changed.body as { maxSeatsPerRequest: number }).maxSeatsPerRequest,
    ).toBe(2);
    await Promise.all(
      [0, 5, 1.5].map((maxSeatsPerRequest) =>
        api('patch', '/admin/settings', admin.token)
          .send({ maxSeatsPerRequest })
          .expect(400),
      ),
    );
    // La app lo necesita: sale en sus ajustes
    const read = await api('get', '/settings', pia.token).expect(200);
    expect(read.body).toMatchObject({ maxSeatsPerRequest: 2 });
  });

  it('lets the admin turn it on, tells the app and records it once', async () => {
    const admin = await login('ana', true);
    const pia = await login('pia', false);

    const changed = await api('patch', '/admin/settings', admin.token)
      .send({ multiDayPublishing: true })
      .expect(200);
    const body = changed.body as AdminSettingsBody;
    expect(body.multiDayPublishing).toBe(true);
    expect(body.updatedBy).toEqual({ id: admin.id, name: 'ana Prueba' });
    expect(body.updatedAt).not.toBeNull();
    // Lo mismo otra vez no es un cambio
    await api('patch', '/admin/settings', admin.token)
      .send({ multiDayPublishing: true })
      .expect(200);

    const read = await api('get', '/settings', pia.token).expect(200);
    expect(read.body).toEqual({
      '@type': 'PlatformSettings',
      href: '/api/settings',
      multiDayPublishing: true,
      maxSeatsPerRequest: 1,
      searchRangeControl: 'question',
    });
    const audited = await dataSource.query<{ details: object }[]>(
      `SELECT details FROM admin_actions
       WHERE admin_id = $1 AND action = 'setting.changed'`,
      [admin.id],
    );
    expect(audited.map(({ details }) => details)).toEqual([
      { setting: 'multiDayPublishing', previous: false, value: true },
    ]);
  });

  it('leaves the settings that are not sent and checks their type', async () => {
    const admin = await login('ana', true);

    const same = await api('patch', '/admin/settings', admin.token)
      .send({})
      .expect(200);
    expect((same.body as AdminSettingsBody).updatedAt).toBeNull();
    await api('patch', '/admin/settings', admin.token)
      .send({ multiDayPublishing: 'yes' })
      .expect(400);
  });

  it('is read by anyone with a session and changed only by an admin', async () => {
    const pia = await login('pia', false);

    await request(app.getHttpServer()).get('/api/settings').expect(401);
    await api('get', '/admin/settings', pia.token).expect(403);
    await api('patch', '/admin/settings', pia.token)
      .send({ multiDayPublishing: true })
      .expect(403);
  });
});
