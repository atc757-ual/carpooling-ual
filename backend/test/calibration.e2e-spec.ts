import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { madridDayKey } from '../src/shared/time/madrid-day';
import { registerUser } from './support/accounts';
import { deleteTestUsers } from './support/cleanup';
import { publishableDeparture, setDepartureIn } from './support/trips';

// Informe de calibración del gemelo en el panel: lo que predijo frente a lo
// que pasó. Los usuarios llevan el prefijo EMAIL_PREFIX; se borran con sus
// viajes, solicitudes, eventos y avisos
const EMAIL_PREFIX = 'calibration-e2e-';
const PASSWORD = 'secret-password';
const UAL_CAMPUS = { type: 'Point', coordinates: [-2.4058, 36.8297] };
const ALMERIA_CENTRE = { type: 'Point', coordinates: [-2.4637, 36.8381] };
const MINUTE_MS = 60_000;

interface DayCalibrationBody {
  day: string;
  isSynthetic: boolean;
  pickups: number;
  notices: { hits: number; falseAlarms: number; missed: number };
}

describe('Calibration report API (e2e)', () => {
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
  });

  afterAll(async () => {
    await app.close();
  });

  function api(
    method: 'get' | 'post' | 'put',
    path: string,
    token: string,
  ): request.Test {
    return request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function login(
    name: string,
    profiles: string[],
    isAdmin = false,
  ): Promise<{ id: string; token: string }> {
    const email = `${EMAIL_PREFIX}${name}@ual.es`;
    const id = await registerUser(app, {
      name,
      email,
      password: PASSWORD,
      profiles,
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

  // Una recogida de ayer: el pasajero subió 8 min tarde y el gemelo avisó
  async function latePickupYesterday(): Promise<void> {
    const driver = await login('dan', ['driver']);
    await api('put', '/users/me/driver-declaration', driver.token).expect(200);
    const vehicle = await api('post', '/vehicles', driver.token)
      .send({
        plate: '9903BCD',
        capacity: 4,
        brand: 'Seat',
        model: 'Ibiza',
        color: 'blue',
        engine: 'hybrid',
        declarationVersion: '1.0',
      })
      .expect(201);
    const trip = await api('post', '/trips', driver.token)
      .send({
        originName: 'Almería',
        destinationName: 'Campus UAL',
        vehicleId: (vehicle.body as { id: string }).id,
        origin: ALMERIA_CENTRE,
        destination: UAL_CAMPUS,
        departureAt: publishableDeparture().toISOString(),
        offeredSeats: 2,
      })
      .expect(201);
    const tripId = (trip.body as { id: string }).id;
    await setDepartureIn(dataSource, tripId, 20);
    const passenger = await login('pia', ['passenger']);
    const seatRequest = await api(
      'post',
      `/trips/${tripId}/requests`,
      passenger.token,
    ).expect(201);
    const requestId = (seatRequest.body as { id: string }).id;
    await api('post', `/requests/${requestId}/accept`, driver.token).expect(
      200,
    );
    const pickupAt = new Date(Date.now() - 24 * 60 * MINUTE_MS);
    await dataSource.query(
      'UPDATE requests SET pickup_at = $2, boarded_at = $3 WHERE id = $1',
      [requestId, pickupAt, new Date(pickupAt.getTime() + 8 * MINUTE_MS)],
    );
    await dataSource.transaction((manager) =>
      app.get(NotificationsService).notify(manager, [passenger.id], {
        type: 'trip_delayed',
        tripId,
        requestId,
      }),
    );
  }

  it('rejects users without the admin profile (403)', async () => {
    const { token } = await login('pia', ['passenger']);

    await api('get', '/admin/calibration', token).expect(403);
  });

  it('compares the planned pick-up with boarding and checks the delay notices', async () => {
    await latePickupYesterday();
    const admin = await login('ada', ['passenger'], true);

    const response = await api('get', '/admin/calibration', admin.token).expect(
      200,
    );

    const body = response.body as {
      '@type': string;
      thresholdMin: number;
      days: DayCalibrationBody[];
    };
    expect(body).toMatchObject({
      '@type': 'CalibrationReport',
      thresholdMin: 5,
    });
    expect(body.days).toHaveLength(30);
    const yesterday = body.days.find(
      ({ day }) =>
        day === madridDayKey(new Date(Date.now() - 24 * 60 * MINUTE_MS)),
    );
    expect(yesterday).toMatchObject({ isSynthetic: false });
    expect(yesterday?.pickups).toBeGreaterThanOrEqual(1);
    expect(yesterday?.notices.hits).toBeGreaterThanOrEqual(1);
  });
});
