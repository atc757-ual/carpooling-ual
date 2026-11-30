import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { deleteTestUsers } from './support/cleanup';
import {
  lastCodeSentTo,
  registerUser,
  resetOtpSendLimitsForTests,
} from './support/accounts';

// «Descargar mis datos» (RGPD, arts. 15 y 20) de punta a punta: código por
// correo, un solo uso y nada de datos de otra persona. Los usuarios llevan el
// prefijo EMAIL_PREFIX y se borran después de cada test
const EMAIL_PREFIX = 'data-export-e2e-';
const PASSWORD = 'secret-password';
const PIA_EMAIL = `${EMAIL_PREFIX}pia@ual.es`;
const DRIVER_EMAIL = `${EMAIL_PREFIX}driver@ual.es`;
const DRIVER_LAST_NAME = 'Zarategui';
const DRIVER_MESSAGE = 'Salgo en cinco minutos desde la rotonda';
const PIA_MESSAGE = 'Te espero en la parada del autobús';

interface TestUser {
  id: string;
  accessToken: string;
}

interface DataExportBody {
  '@type': string;
  account: { email: string };
  tripsAsDriver: { id: string }[];
  seatRequests: { tripId: string; status: string }[];
  messages: { tripId: string; body: string }[];
}

describe('Data export API (e2e)', () => {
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

  afterEach(async () => {
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
    await resetOtpSendLimitsForTests(app, [PIA_EMAIL, DRIVER_EMAIL]);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createUser(
    name: string,
    email: string,
    lastName?: string,
  ): Promise<TestUser> {
    const id = await registerUser(app, {
      name,
      lastName,
      email,
      password: PASSWORD,
      profiles: ['passenger'],
    });
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const { accessToken } = login.body as { accessToken: string };
    return { id, accessToken };
  }

  // Viaje publicado del conductor, con la solicitud aceptada de la pasajera y
  // un mensaje de cada uno en el chat
  async function insertSharedTrip(
    driverId: string,
    passengerId: string,
  ): Promise<string> {
    await dataSource.query(
      `INSERT INTO driver_profiles (user_id, is_active, has_license_declared, license_declared_at)
       VALUES ($1, true, true, now())
       ON CONFLICT (user_id) DO UPDATE SET is_active = true`,
      [driverId],
    );
    const [vehicle] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO vehicles (driver_id, plate, capacity)
       VALUES ($1, $2, 4)
       RETURNING id`,
      [driverId, `${driverId.slice(0, 4)}BCD`.toUpperCase()],
    );
    const [trip] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO trips (
         driver_id, vehicle_id, origin, destination, origin_name, destination_name,
         departure_at, offered_seats, available_seats, max_detour_min, status
       ) VALUES (
         $1, $2,
         ST_SetSRID(ST_MakePoint(-2.4637, 36.834), 4326)::geography,
         ST_SetSRID(ST_MakePoint(-2.4046, 36.8295), 4326)::geography,
         'Almería Centro', 'Campus UAL',
         now() + interval '2 days', 3, 2, 15, 'published'
       ) RETURNING id`,
      [driverId, vehicle.id],
    );
    await dataSource.query(
      `INSERT INTO requests (trip_id, passenger_id, seats, is_priority, status, answered_at)
       VALUES ($1, $2, 1, false, 'accepted', now())`,
      [trip.id, passengerId],
    );
    await dataSource.query(
      `INSERT INTO chat_messages (trip_id, author_id, kind, body)
       VALUES ($1, $2, 'text', $3), ($1, $4, 'text', $5)`,
      [trip.id, driverId, DRIVER_MESSAGE, passengerId, PIA_MESSAGE],
    );
    return trip.id;
  }

  function askForCode(accessToken: string): request.Test {
    return request(app.getHttpServer())
      .post('/api/users/me/data-export')
      .set('Authorization', `Bearer ${accessToken}`);
  }

  function confirm(accessToken: string, code: string): request.Test {
    return request(app.getHttpServer())
      .post('/api/users/me/data-export/confirm')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ code });
  }

  it('downloads the data of the user as a JSON file, without data of other people', async () => {
    const driver = await createUser('Dmitri', DRIVER_EMAIL, DRIVER_LAST_NAME);
    const pia = await createUser('Pía', PIA_EMAIL);
    const tripId = await insertSharedTrip(driver.id, pia.id);

    await askForCode(pia.accessToken).expect(202);
    const response = await confirm(
      pia.accessToken,
      lastCodeSentTo(app, PIA_EMAIL),
    ).expect(200);

    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="carpooling-ual-mis-datos-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const body = response.body as DataExportBody;
    expect(body['@type']).toBe('DataExport');
    expect(body.account.email).toBe(PIA_EMAIL);
    expect(body.tripsAsDriver).toEqual([]);
    expect(body.seatRequests).toEqual([
      expect.objectContaining({ tripId, status: 'accepted' }),
    ]);
    expect(body.messages).toEqual([
      expect.objectContaining({ tripId, body: PIA_MESSAGE }),
    ]);

    // Ni el correo, ni el apellido, ni los mensajes del conductor
    const text = JSON.stringify(body);
    expect(text).not.toContain(DRIVER_EMAIL);
    expect(text).not.toContain(DRIVER_LAST_NAME);
    expect(text).not.toContain(DRIVER_MESSAGE);
    expect(text).not.toContain('password');
  });

  it('gives the driver the trips they published', async () => {
    const driver = await createUser('Dmitri', DRIVER_EMAIL, DRIVER_LAST_NAME);
    const pia = await createUser('Pía', PIA_EMAIL);
    const tripId = await insertSharedTrip(driver.id, pia.id);

    await askForCode(driver.accessToken).expect(202);
    const response = await confirm(
      driver.accessToken,
      lastCodeSentTo(app, DRIVER_EMAIL),
    ).expect(200);

    const body = response.body as DataExportBody;
    expect(body.tripsAsDriver).toEqual([
      expect.objectContaining({ id: tripId }),
    ]);
    expect(body.seatRequests).toEqual([]);
    expect(JSON.stringify(body)).not.toContain(PIA_EMAIL);
    expect(JSON.stringify(body)).not.toContain(PIA_MESSAGE);
  });

  it('accepts each code only once and rejects a wrong one with 400 INVALID_VERIFICATION_CODE', async () => {
    const pia = await createUser('Pía', PIA_EMAIL);

    await askForCode(pia.accessToken).expect(202);
    const code = lastCodeSentTo(app, PIA_EMAIL);
    const wrongCode = code === '000000' ? '111111' : '000000';

    await confirm(pia.accessToken, wrongCode)
      .expect(400)
      .expect(({ body }) =>
        expect(body).toMatchObject({ code: 'INVALID_VERIFICATION_CODE' }),
      );
    await confirm(pia.accessToken, code).expect(200);
    await confirm(pia.accessToken, code)
      .expect(400)
      .expect(({ body }) =>
        expect(body).toMatchObject({ code: 'INVALID_VERIFICATION_CODE' }),
      );
  });

  it('rejects a malformed code with 400 VALIDATION_FAILED', async () => {
    const pia = await createUser('Pía', PIA_EMAIL);

    await confirm(pia.accessToken, 'abc')
      .expect(400)
      .expect(({ body }) =>
        expect(body).toMatchObject({ code: 'VALIDATION_FAILED' }),
      );
  });

  it('requires a session for both endpoints (401)', async () => {
    await request(app.getHttpServer())
      .post('/api/users/me/data-export')
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/users/me/data-export/confirm')
      .send({ code: '123456' })
      .expect(401);
  });
});
