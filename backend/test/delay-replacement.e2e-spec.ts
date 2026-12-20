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

// Buscar otro viaje sin soltar la plaza del que llega tarde (16/12/2026): el
// pasajero pide plaza «en sustitución» y conserva la suya hasta que se la
// aceptan. Los usuarios llevan el prefijo EMAIL_PREFIX; se borran con sus
// viajes, solicitudes, eventos y avisos
const EMAIL_PREFIX = 'delay-replacement-e2e-';
const PASSWORD = 'secret-password';
const UAL_CAMPUS = { type: 'Point', coordinates: [-2.4058, 36.8297] };
const ALMERIA_CENTRE = { type: 'Point', coordinates: [-2.4637, 36.8381] };

interface Body {
  id: string;
  status: string;
  boardCode: string | null;
  replacesRequestId: string | null;
  rejectionReason: string | null;
}

describe('Delay replacement API (e2e)', () => {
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

  // Un conductor con su vehículo y un viaje publicado al campus
  async function publishTrip(
    name: string,
    plate: string,
  ): Promise<{ driver: string; tripId: string }> {
    const driver = await tokenFor(name, ['driver']);
    await api('put', '/users/me/driver-declaration', driver).expect(200);
    const vehicle = await api('post', '/vehicles', driver)
      .send({
        plate,
        capacity: 4,
        brand: 'Seat',
        model: 'Ibiza',
        color: 'blue',
        engine: 'hybrid',
        declarationVersion: '1.1',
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
    return { driver, tripId: (trip.body as { id: string }).id };
  }

  // El viaje de Dan en curso, con Pia aceptada y sin subir, y con el aviso
  // de retraso del gemelo; el de Eva, publicado y saliendo en 30 min
  async function delayedSeatAndAnotherTrip(): Promise<{
    passenger: string;
    late: { driver: string; tripId: string; requestId: string };
    other: { driver: string; tripId: string };
  }> {
    const late = await publishTrip('dan', '9903BCD');
    const other = await publishTrip('eva', '9904BCD');
    await setDepartureIn(dataSource, late.tripId, 20);
    const passenger = await tokenFor('pia', ['passenger']);
    const seat = await api(
      'post',
      `/trips/${late.tripId}/requests`,
      passenger,
    ).expect(201);
    const requestId = (seat.body as Body).id;
    await api('post', `/requests/${requestId}/accept`, late.driver).expect(200);
    await setDepartureIn(dataSource, late.tripId, 5);
    await api('post', `/trips/${late.tripId}/start`, late.driver).expect(200);
    await setDepartureIn(dataSource, other.tripId, 30);
    const [{ id: passengerId }] = await dataSource.query<{ id: string }[]>(
      'SELECT id FROM users WHERE email = $1',
      [`${EMAIL_PREFIX}pia@ual.es`],
    );
    const notifications = app.get(NotificationsService);
    await dataSource.transaction((manager) =>
      notifications.notify(manager, [passengerId], {
        type: 'trip_delayed',
        tripId: late.tripId,
        requestId,
      }),
    );
    return { passenger, late: { ...late, requestId }, other };
  }

  async function requestStatus(token: string, id: string): Promise<Body> {
    const found = await api('get', `/requests/${id}`, token).expect(200);
    return found.body as Body;
  }

  it('searches alternatives and keeps the seat until the new one is accepted', async () => {
    const { passenger, late, other } = await delayedSeatAndAnotherTrip();

    await api(
      'get',
      `/requests/${late.requestId}/relocation-options`,
      passenger,
    ).expect(200);
    const replacement = await api(
      'post',
      `/trips/${other.tripId}/requests`,
      passenger,
    )
      .send({ replacesRequestId: late.requestId })
      .expect(201);
    const replacementBody = replacement.body as Body;
    expect(replacementBody).toMatchObject({
      status: 'pending',
      replacesRequestId: late.requestId,
    });
    // Mientras espera, sigue con su plaza
    expect(await requestStatus(passenger, late.requestId)).toMatchObject({
      status: 'accepted',
    });

    await api(
      'post',
      `/requests/${replacementBody.id}/accept`,
      other.driver,
    ).expect(200);

    expect(await requestStatus(passenger, late.requestId)).toMatchObject({
      status: 'cancelled',
      rejectionReason: 'driver_delayed',
    });
    expect(await requestStatus(passenger, replacementBody.id)).toMatchObject({
      status: 'accepted',
    });
    // Sin penalización, como al dejar el viaje
    const requesting = await api(
      'get',
      '/users/me/requesting-status',
      passenger,
    ).expect(200);
    expect(requesting.body).toMatchObject({ lateCancellations: 0 });
  });

  it('cancels the pending replacement if the passenger boards the late car', async () => {
    const { passenger, late, other } = await delayedSeatAndAnotherTrip();
    const replacement = await api(
      'post',
      `/trips/${other.tripId}/requests`,
      passenger,
    )
      .send({ replacesRequestId: late.requestId })
      .expect(201);
    const { boardCode } = await requestStatus(passenger, late.requestId);

    await api('post', `/requests/${late.requestId}/board`, late.driver)
      .send({ code: boardCode })
      .expect(200);

    expect(
      await requestStatus(passenger, (replacement.body as Body).id),
    ).toMatchObject({ status: 'cancelled' });
  });

  it('refuses to replace a seat without a delay notice or on the same trip', async () => {
    const { passenger, late } = await delayedSeatAndAnotherTrip();
    const third = await publishTrip('flo', '9905BCD');
    await setDepartureIn(dataSource, third.tripId, 30);
    // Sin aviso de retraso para esta solicitud: una que no existe
    const unknown = await api(
      'post',
      `/trips/${third.tripId}/requests`,
      passenger,
    )
      .send({ replacesRequestId: '00000000-0000-4000-8000-000000000000' })
      .expect(409);
    expect(unknown.body).toMatchObject({ code: 'REQUEST_NOT_REPLACEABLE' });

    const sameTrip = await api(
      'post',
      `/trips/${late.tripId}/requests`,
      passenger,
    )
      .send({ replacesRequestId: late.requestId })
      .expect(409);
    expect(sameTrip.body).toMatchObject({ code: 'TRIP_NOT_OPEN' });
  });
});
