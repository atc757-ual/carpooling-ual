import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { deleteTestUsers } from './support/cleanup';
import { publishableDeparture, setDepartureIn } from './support/trips';
import { registerUser } from './support/accounts';

// Soltar la plaza cuando el gemelo avisa de que el conductor llega tarde
// (ciclo de vuelta, PR B2). Los usuarios llevan el prefijo EMAIL_PREFIX; se
// borran con sus viajes, solicitudes, eventos y avisos
const EMAIL_PREFIX = 'driver-delay-e2e-';
const PASSWORD = 'secret-password';
const UAL_CAMPUS = { type: 'Point', coordinates: [-2.4058, 36.8297] };
const ALMERIA_CENTRE = { type: 'Point', coordinates: [-2.4637, 36.8381] };

describe('Driver delay API (e2e)', () => {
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

  async function tokenFor(name: string, profiles: string[]): Promise<string> {
    const email = `${EMAIL_PREFIX}${name}@ual.es`;
    await registerUser(app, { name, email, password: PASSWORD, profiles });
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return (login.body as { accessToken: string }).accessToken;
  }

  // Un viaje en curso con un pasajero aceptado que aún no ha subido
  async function tripInProgress(): Promise<{
    passenger: string;
    passengerId: string;
    tripId: string;
    requestId: string;
  }> {
    const driver = await tokenFor('dan', ['driver']);
    await api('put', '/users/me/driver-declaration', driver).expect(200);
    const vehicle = await api('post', '/vehicles', driver)
      .send({
        plate: '9902BCD',
        capacity: 4,
        brand: 'Seat',
        model: 'Ibiza',
        color: 'blue',
        engine: 'hybrid',
        declarationVersion: '1.0',
      })
      .expect(201);
    const trip = await api('post', '/trips', driver)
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
    const passenger = await tokenFor('pia', ['passenger']);
    const seatRequest = await api(
      'post',
      `/trips/${tripId}/requests`,
      passenger,
    ).expect(201);
    const requestId = (seatRequest.body as { id: string }).id;
    const [{ id: passengerId }] = await dataSource.query<{ id: string }[]>(
      'SELECT id FROM users WHERE email = $1',
      [`${EMAIL_PREFIX}pia@ual.es`],
    );
    await api('post', `/requests/${requestId}/accept`, driver).expect(200);
    await setDepartureIn(dataSource, tripId, 5);
    await api('post', `/trips/${tripId}/start`, driver).expect(200);
    return { passenger, passengerId, tripId, requestId };
  }

  // El aviso que da el gemelo al detectar el retraso (TripDelayMonitor)
  async function warnDelay(
    passengerId: string,
    tripId: string,
    requestId: string,
  ): Promise<void> {
    const notifications = app.get(NotificationsService);
    await dataSource.transaction((manager) =>
      notifications.notify(manager, [passengerId], {
        type: 'trip_delayed',
        tripId,
        requestId,
      }),
    );
  }

  it('does not let the passenger leave without a delay notice', async () => {
    const { passenger, requestId } = await tripInProgress();

    const status = await api(
      'get',
      `/requests/${requestId}/driver-delay`,
      passenger,
    ).expect(200);
    expect(status.body).toEqual({ '@type': 'DriverDelay', canLeave: false });
    const refused = await api(
      'post',
      `/requests/${requestId}/leave-delayed`,
      passenger,
    ).expect(409);
    expect(refused.body).toMatchObject({ code: 'DRIVER_NOT_DELAYED' });
  });

  it('lets a warned passenger leave without penalty and offers relocation', async () => {
    const { passenger, passengerId, tripId, requestId } =
      await tripInProgress();
    await warnDelay(passengerId, tripId, requestId);

    const status = await api(
      'get',
      `/requests/${requestId}/driver-delay`,
      passenger,
    ).expect(200);
    expect(status.body).toMatchObject({ canLeave: true });

    const left = await api(
      'post',
      `/requests/${requestId}/leave-delayed`,
      passenger,
    ).expect(200);
    expect(left.body).toMatchObject({
      status: 'cancelled',
      rejectionReason: 'driver_delayed',
    });
    // Era su único pasajero: el viaje termina
    const trip = await api('get', `/trips/${tripId}`, passenger).expect(200);
    expect(trip.body).toMatchObject({ status: 'finished' });
    // Sin penalización y con las opciones de reubicación
    const requesting = await api(
      'get',
      '/users/me/requesting-status',
      passenger,
    ).expect(200);
    expect(requesting.body).toMatchObject({ lateCancellations: 0 });
    await api(
      'get',
      `/requests/${requestId}/relocation-options`,
      passenger,
    ).expect(200);
    // Ya no puede volver a soltarla
    await api('post', `/requests/${requestId}/leave-delayed`, passenger).expect(
      409,
    );
  });
});
