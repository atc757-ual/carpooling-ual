import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { deleteTestUsers } from './support/cleanup';
import { registerUser } from './support/accounts';
import {
  lockPlatformSettings,
  setMaxSeatsPerRequest,
} from './support/platform-settings-lock';

// Solicitudes de plaza (RF-08 a RF-10) de punta a punta por HTTP. Los usuarios
// llevan el prefijo EMAIL_PREFIX; en afterEach se borran sus eventos, viajes
// (las solicitudes caen en cascada) y usuarios
const EMAIL_PREFIX = 'requests-e2e-';
const PASSWORD = 'secret-password';
// El parking P1 del seed: el campus, un lugar público
const UAL_CAMPUS = { type: 'Point', coordinates: [-2.401719, 36.828856] };
const ALMERIA_CENTRE = { type: 'Point', coordinates: [-2.4637, 36.8381] };

describe('Seat requests API (e2e)', () => {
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
    await registerUser(app, {
      name,
      email,
      password: PASSWORD,
      profiles,
    });
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return (login.body as { accessToken: string }).accessToken;
  }

  // Conductor listo con un viaje publicado de offeredSeats plazas
  async function driverWithTrip(
    offeredSeats = 2,
    driverName = 'dan',
    plate = '9801BCD',
  ): Promise<{ driver: string; tripId: string }> {
    const driver = await tokenFor(driverName, ['driver']);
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
        originName: 'Roquetas de Mar',
        destinationName: 'Campus UAL',
        vehicleId: (vehicle.body as { id: string }).id,
        origin: ALMERIA_CENTRE,
        destination: UAL_CAMPUS,
        departureAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        offeredSeats,
      })
      .expect(201);
    return { driver, tripId: (trip.body as { id: string }).id };
  }

  async function requestSeat(
    passenger: string,
    tripId: string,
  ): Promise<{ id: string; href: string }> {
    const response = await api(
      'post',
      `/trips/${tripId}/requests`,
      passenger,
    ).expect(201);
    return response.body as { id: string; href: string };
  }

  it('persists and returns the passenger pickup context', async () => {
    const { tripId } = await driverWithTrip();
    const passenger = await tokenFor('pickup-passenger', ['passenger']);
    const pickupLocation = {
      type: 'Point',
      coordinates: [-2.5, 36.82],
    };

    const created = await api('post', `/trips/${tripId}/requests`, passenger)
      .send({
        direction: 'to-campus',
        pickupLocation,
        pickupName: 'Calle Real',
      })
      .expect(201);

    expect(created.body).toMatchObject({
      direction: 'to-campus',
      pickupLocation,
      pickupName: 'Calle Real',
      pickupAt: expect.any(String) as string,
    });
    const listed = await api('get', '/users/me/requests', passenger).expect(
      200,
    );
    const [listedRequest] = listed.body as {
      id: string;
      direction: string;
      pickupLocation: typeof pickupLocation;
      pickupName: string;
    }[];
    expect(listedRequest).toMatchObject({
      id: (created.body as { id: string }).id,
      direction: 'to-campus',
      pickupLocation,
      pickupName: 'Calle Real',
    });
  });

  it('keeps where the passenger gets off on the return from campus', async () => {
    const { tripId } = await driverWithTrip(2);
    const passenger = await tokenFor('dropoff-passenger', ['passenger']);
    const dropoffLocation = { type: 'Point', coordinates: [-2.55, 36.8] };

    const created = await api('post', `/trips/${tripId}/requests`, passenger)
      .send({
        direction: 'from-campus',
        dropoffLocation,
        dropoffName: 'Avenida Carlos III, 12',
      })
      .expect(201);

    expect(created.body).toMatchObject({
      direction: 'from-campus',
      dropoffLocation,
      dropoffName: 'Avenida Carlos III, 12',
    });

    // En la ida no hay bajada (se baja en el campus) aunque se mande
    const other = await tokenFor('dropoff-to-campus', ['passenger']);
    const toCampus = await api('post', `/trips/${tripId}/requests`, other)
      .send({
        direction: 'to-campus',
        pickupLocation: dropoffLocation,
        pickupName: 'Calle Real',
        dropoffLocation,
        dropoffName: 'Calle Real',
      })
      .expect(201);
    expect(toCampus.body).toMatchObject({
      dropoffLocation: null,
      dropoffName: null,
    });
  });

  it('shows the passenger with a seat their pickup, never the home of the driver', async () => {
    const { driver, tripId } = await driverWithTrip(2);
    const passenger = await tokenFor('leg-passenger', ['passenger']);
    const pickupLocation = { type: 'Point', coordinates: [-2.43, 36.835] };
    const created = await api('post', `/trips/${tripId}/requests`, passenger)
      .send({
        direction: 'to-campus',
        pickupLocation,
        pickupName: 'Calle Real',
      })
      .expect(201);
    await api(
      'post',
      `/requests/${(created.body as { id: string }).id}/accept`,
      driver,
    ).expect(200);

    const seen = await api('get', `/trips/${tripId}`, passenger).expect(200);
    expect(seen.body).toMatchObject({
      origin: pickupLocation,
      originName: 'Calle Real',
      isLocationApproximate: false,
    });
    const route = await api('get', `/trips/${tripId}/route`, passenger).expect(
      200,
    );
    const geometry = (route.body as { geometry: { coordinates: number[][] } })
      .geometry;
    expect(geometry.coordinates[0]).toEqual(pickupLocation.coordinates);

    // El conductor sigue viendo su salida
    const own = await api('get', `/trips/${tripId}`, driver).expect(200);
    expect(own.body).toMatchObject({ originName: 'Roquetas de Mar' });
  });

  it('requires both dropoff fields when one is sent', async () => {
    const { tripId } = await driverWithTrip();
    const passenger = await tokenFor('dropoff-half', ['passenger']);
    const response = await api('post', `/trips/${tripId}/requests`, passenger)
      .send({ direction: 'from-campus', dropoffName: 'Calle Real' })
      .expect(400);

    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('requires pickup location data when direction is to campus', async () => {
    const { tripId } = await driverWithTrip();
    const passenger = await tokenFor('pickup-missing', ['passenger']);
    const response = await api('post', `/trips/${tripId}/requests`, passenger)
      .send({ direction: 'to-campus' })
      .expect(400);

    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('full flow: request → accept (trip confirmed, plate visible) → cancel (trip reopened)', async () => {
    const { driver, tripId } = await driverWithTrip(2);
    const pia = await tokenFor('pia', ['passenger']);

    const created = await api('post', `/trips/${tripId}/requests`, pia).expect(
      201,
    );
    const seatRequest = created.body as {
      id: string;
      passenger: { id: string };
    };
    expect(created.body).toEqual({
      '@type': 'SeatRequest',
      id: seatRequest.id,
      href: `/api/requests/${seatRequest.id}`,
      trip: { id: tripId, href: `/api/trips/${tripId}` },
      passenger: {
        id: seatRequest.passenger.id,
        name: 'pia',
        avatarKey: null,
        preferences: {
          conversation: null,
          music: null,
          smoking: null,
          pets: null,
        },
      },
      status: 'pending',
      seats: 1,
      isPriority: false,
      direction: null,
      pickupLocation: null,
      pickupName: null,
      dropoffLocation: null,
      dropoffName: null,
      stopId: null,
      pickupAt: null,
      requestedAt: expect.any(String) as string,
      answeredAt: null,
      cancelledAt: null,
      vehiclePlate: null,
      rejectionReason: null,
      boardCode: null,
      replacesRequestId: null,
      boardedAt: null,
      droppedOffAt: null,
      droppedOffBy: null,
    });
    expect(created.headers.location).toBe(`/api/requests/${seatRequest.id}`);

    const accepted = await api(
      'post',
      `/requests/${seatRequest.id}/accept`,
      driver,
    ).expect(200);
    expect(accepted.body).toMatchObject({
      status: 'accepted',
      vehiclePlate: '9801BCD',
    });
    const confirmedTrip = await api('get', `/trips/${tripId}`, pia).expect(200);
    expect(confirmedTrip.body).toMatchObject({
      status: 'confirmed',
      availableSeats: 1,
    });

    await api('post', `/requests/${seatRequest.id}/cancel`, pia).expect(200);
    const reopenedTrip = await api('get', `/trips/${tripId}`, pia).expect(200);
    expect(reopenedTrip.body).toMatchObject({
      status: 'published',
      availableSeats: 2,
    });
  });

  it('returns 409 TOO_MANY_PENDING_REQUESTS after three overlapping requests', async () => {
    const passenger = await tokenFor('pia', ['passenger']);
    const trips = await Promise.all(
      ['dan-a', 'dan-b', 'dan-c', 'dan-d'].map((name, index) =>
        driverWithTrip(2, name, `98${index}1BCD`),
      ),
    );
    for (const { tripId } of trips.slice(0, 3)) {
      await requestSeat(passenger, tripId);
    }

    const response = await api(
      'post',
      `/trips/${trips[3].tripId}/requests`,
      passenger,
    ).expect(409);

    expect(response.body).toMatchObject({ code: 'TOO_MANY_PENDING_REQUESTS' });
  });

  // Con 1 plaza por solicitud (el ajuste desde el 03/12/2026), solo la suya
  it('answers 400 SEATS_ABOVE_LIMIT above the seats per request of the panel', async () => {
    const release = await lockPlatformSettings(dataSource);
    try {
      const { tripId } = await driverWithTrip(3);
      const pia = await tokenFor('pia', ['passenger']);

      const response = await api('post', `/trips/${tripId}/requests`, pia)
        .send({ seats: 2 })
        .expect(400);

      expect(response.body).toMatchObject({ code: 'SEATS_ABOVE_LIMIT' });
    } finally {
      await release();
    }
  });

  it('requests several seats: they are taken and given back together', async () => {
    // El panel permite pedir varias (con acompañantes)
    const release = await lockPlatformSettings(dataSource);
    await setMaxSeatsPerRequest(dataSource, 2);
    try {
      await requestSeveralSeats();
    } finally {
      await release();
    }
  });

  async function requestSeveralSeats(): Promise<void> {
    const { driver, tripId } = await driverWithTrip(3);
    const pia = await tokenFor('pia', ['passenger']);
    const leo = await tokenFor('leo', ['passenger']);

    const created = await api('post', `/trips/${tripId}/requests`, pia)
      .send({ seats: 2 })
      .expect(201);
    const { id, seats } = created.body as { id: string; seats: number };
    expect(seats).toBe(2);
    await api('post', `/requests/${id}/accept`, driver).expect(200);
    const trip = await api('get', `/trips/${tripId}`, pia).expect(200);
    expect(trip.body).toMatchObject({ availableSeats: 1 });

    // Quedan 1: otras 2 no caben
    const full = await api('post', `/trips/${tripId}/requests`, leo)
      .send({ seats: 2 })
      .expect(409);
    expect(full.body).toMatchObject({ code: 'TRIP_FULL' });

    await api('post', `/requests/${id}/cancel`, pia).expect(200);
    const reopened = await api('get', `/trips/${tripId}`, pia).expect(200);
    expect(reopened.body).toMatchObject({
      status: 'published',
      availableSeats: 3,
    });
  }

  it('validates the seats of a request (1 to 4)', async () => {
    const { tripId } = await driverWithTrip(4);
    const pia = await tokenFor('pia', ['passenger']);

    await api('post', `/trips/${tripId}/requests`, pia)
      .send({ seats: 5 })
      .expect(400);
    await api('post', `/trips/${tripId}/requests`, pia)
      .send({ seats: 0 })
      .expect(400);
  });

  it('answers 409 TRIP_FULL when there are no seats left', async () => {
    const { driver, tripId } = await driverWithTrip(1);
    const pia = await tokenFor('pia', ['passenger']);
    const leo = await tokenFor('leo', ['passenger']);
    const first = await requestSeat(pia, tripId);
    await api('post', `/requests/${first.id}/accept`, driver).expect(200);

    const response = await api('post', `/trips/${tripId}/requests`, leo).expect(
      409,
    );

    expect(response.body).toMatchObject({ code: 'TRIP_FULL' });
  });

  it('lets the driver list the requests of the trip, with pagination headers', async () => {
    const { driver, tripId } = await driverWithTrip(3);
    await requestSeat(await tokenFor('pia', ['passenger']), tripId);
    await requestSeat(await tokenFor('leo', ['passenger']), tripId);

    const response = await api(
      'get',
      `/trips/${tripId}/requests?limit=1`,
      driver,
    ).expect(200);

    expect(response.headers['x-total-count']).toBe('2');
    expect(response.headers['x-result-count']).toBe('1');
  });

  it('lets the passenger list their requests', async () => {
    const { tripId } = await driverWithTrip();
    const pia = await tokenFor('pia', ['passenger']);
    await requestSeat(pia, tripId);

    const response = await api('get', '/users/me/requests', pia).expect(200);

    expect(response.body).toMatchObject([
      { '@type': 'SeatRequest', trip: { id: tripId } },
    ]);
  });

  it('keeps requests private: a stranger gets 404', async () => {
    const { tripId } = await driverWithTrip();
    const pia = await tokenFor('pia', ['passenger']);
    const sam = await tokenFor('sam', ['passenger']);
    const seatRequest = await requestSeat(pia, tripId);

    const response = await api(
      'get',
      seatRequest.href.replace('/api', ''),
      sam,
    ).expect(404);

    expect(response.body).toMatchObject({ code: 'REQUEST_NOT_FOUND' });
  });

  it('checks the profile of each action', async () => {
    const { driver, tripId } = await driverWithTrip();
    const pia = await tokenFor('pia', ['passenger']);
    const seatRequest = await requestSeat(pia, tripId);

    const passengerAccepts = await api(
      'post',
      `/requests/${seatRequest.id}/accept`,
      pia,
    ).expect(403);
    const driverRequests = await api(
      'post',
      `/trips/${tripId}/requests`,
      driver,
    ).expect(403);

    expect(passengerAccepts.body).toMatchObject({ code: 'PROFILE_REQUIRED' });
    expect(driverRequests.body).toMatchObject({ code: 'PROFILE_REQUIRED' });
  });

  it('rejects a request and does not accept it afterwards', async () => {
    const { driver, tripId } = await driverWithTrip();
    const pia = await tokenFor('pia', ['passenger']);
    const seatRequest = await requestSeat(pia, tripId);

    const rejected = await api(
      'post',
      `/requests/${seatRequest.id}/reject`,
      driver,
    ).expect(200);
    const acceptAfter = await api(
      'post',
      `/requests/${seatRequest.id}/accept`,
      driver,
    ).expect(409);

    expect(rejected.body).toMatchObject({ status: 'rejected' });
    expect(acceptAfter.body).toMatchObject({
      code: 'INVALID_REQUEST_TRANSITION',
    });
  });
});
