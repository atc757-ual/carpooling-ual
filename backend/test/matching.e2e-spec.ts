import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import {
  OsrmClient,
  OsrmUnavailableError,
} from '../src/modules/trips/osrm.client';
import { registerUser } from './support/accounts';
import { deleteTestUsers } from './support/cleanup';

// Búsqueda de viajes (matching, RF-06, RF-07) de punta a punta: un conductor
// publica un viaje del centro de Almería al campus y un pasajero que vive en
// el camino lo encuentra. Siempre con la ruta estimada en línea recta, como en
// el CI: con OSRM en local, la ruta real por carretera puede quedar más lejos
// del punto «en el camino» que la distancia máxima de recogida
const OSRM_DOWN = (): Promise<never> =>
  Promise.reject(new OsrmUnavailableError('disabled in this test'));
const EMAIL_PREFIX = 'matching-e2e-';
const PASSWORD = 'secret-password';
const ALMERIA_CENTRE = { type: 'Point', coordinates: [-2.4637, 36.8381] };
// A mitad de camino entre el centro y el campus
const ON_THE_WAY = { type: 'Point', coordinates: [-2.435, 36.834] };
// Roquetas de Mar: a más de 2 km de la ruta
const FAR_AWAY = { type: 'Point', coordinates: [-2.6, 36.76] };
const MINUTES = 60_000;
// Los viajes salen dentro de 5 días, una franja que no usa ningún otro test
// e2e: corren en paralelo sobre la misma base de datos, y así la búsqueda no
// encuentra viajes de otros tests que cambien lo que se comprueba. (Si
// encontrara uno justo cuando su limpieza lo borra con su vehículo, la
// búsqueda ya lo descarta en lugar de fallar)
const DAYS_AHEAD = 5;

interface TripMatchBody {
  id: string;
  campusParking: { id: string; name: string } | null;
  driver: { name: string; tripCount: number; rating: number | null };
  vehicle: { brand: string; model: string; color: string };
  offeredSeats: number;
  availableSeats: number;
  detourMin: number;
  score: number;
}

describe('Matching API (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let tripId: string;
  let departureAt: Date;
  let passengerToken: string;
  let driverToken: string;
  let vehicleId: string;
  let campusLocation: unknown;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OsrmClient)
      .useValue({ route: OSRM_DOWN, routeWithLegs: OSRM_DOWN })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    driverToken = await tokenFor('lucia', ['driver']);
    await api('put', '/users/me/driver-declaration', driverToken).expect(200);
    const vehicle = await api('post', '/vehicles', driverToken)
      .send({
        plate: '9900BCD',
        capacity: 3,
        brand: 'Toyota',
        model: 'Yaris',
        color: 'red',
        engine: 'hybrid',
        declarationVersion: '1.1',
      })
      .expect(201);
    vehicleId = (vehicle.body as { id: string }).id;
    const parking = await api('get', '/campus-parkings/p1', driverToken).expect(
      200,
    );
    campusLocation = (parking.body as { location: unknown }).location;
    departureAt = new Date(Date.now() + DAYS_AHEAD * 24 * 60 * MINUTES);
    const trip = await api('post', '/trips', driverToken)
      .send({
        originName: 'Roquetas de Mar',
        destinationName: 'Campus UAL',
        vehicleId,
        origin: ALMERIA_CENTRE,
        destination: (parking.body as { location: unknown }).location,
        departureAt,
        offeredSeats: 2,
        maxDetourM: 500,
      })
      .expect(201);
    tripId = (trip.body as { id: string }).id;
    passengerToken = await tokenFor('mario', ['passenger']);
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

  // Llegar al campus ~20 min después de la salida, con margen de una hora
  function search(overrides: Record<string, unknown> = {}): request.Test {
    return api('post', '/trips/search', passengerToken).send({
      place: ON_THE_WAY,
      parkingId: 'p1',
      direction: 'to-campus',
      desiredAt: new Date(departureAt.getTime() + 20 * MINUTES),
      marginMin: 60,
      ...overrides,
    });
  }

  it('finds the trip that passes near the passenger', async () => {
    const response = await search().expect(200);

    const matches = response.body as TripMatchBody[];
    const match = matches.find(({ id }) => id === tripId);
    expect(match).toMatchObject({
      '@type': 'TripMatch',
      href: `/api/trips/${tripId}`,
      campusParking: { id: 'p1', name: 'Parking P1 (Sur)' },
      driver: {
        name: 'lucia',
        avatarKey: null,
        tripCount: 0,
        rating: null,
        preferences: {
          conversation: null,
          music: null,
          smoking: null,
          pets: null,
        },
      },
      vehicle: {
        brand: 'Toyota',
        model: 'Yaris',
        color: 'red',
      },
      availableSeats: 2,
      offeredSeats: 2,
    });
    // La matrícula solo la ve el pasajero con la plaza aceptada
    expect(match?.vehicle).not.toHaveProperty('plate');
    expect(match?.detourMin).toBeLessThanOrEqual(15);
    expect(match?.score).toBeGreaterThan(0);
    expect(response.headers['x-result-count']).toBe(String(matches.length));
  });

  it('gives no campus parking when there is none any more at its end', async () => {
    // Como si el parking se hubiera movido tras publicar: el viaje acaba a
    // 100 m. Se cambia el viaje y no el parking, que usan otras suites a la vez
    await dataSource.query(
      'UPDATE trips SET destination = ST_Project(destination, 100, 0) WHERE id = $1',
      [tripId],
    );

    const response = await search().expect(200);

    const match = (response.body as TripMatchBody[]).find(
      ({ id }) => id === tripId,
    );
    expect(match).toBeDefined();
    expect(match?.campusParking).toBeNull();
  });

  it('leaves out trips far from the address, the other way or without seats', async () => {
    const ids = async (overrides: Record<string, unknown>) =>
      ((await search(overrides).expect(200)).body as TripMatchBody[]).map(
        ({ id }) => id,
      );

    expect(await ids({ place: FAR_AWAY })).not.toContain(tripId);
    expect(await ids({ direction: 'from-campus' })).not.toContain(tripId);
    expect(await ids({ seats: 3 })).not.toContain(tripId);
  });

  // Con la primera plaza aceptada el viaje pasa a confirmado, pero sigue
  // admitiendo solicitudes: tiene que salir hasta que se llene
  it('keeps a confirmed trip while it has seats left, and drops it when full', async () => {
    const foundTrip = async () =>
      ((await search().expect(200)).body as TripMatchBody[]).find(
        ({ id }) => id === tripId,
      );
    const takeSeat = async (name: string) => {
      const token = await tokenFor(name, ['passenger']);
      const created = await api('post', `/trips/${tripId}/requests`, token)
        .send({ pickupLocation: ON_THE_WAY })
        .expect(201);
      await api(
        'post',
        `/requests/${(created.body as { id: string }).id}/accept`,
        driverToken,
      ).expect(200);
    };

    await takeSeat('pedro');
    expect(await foundTrip()).toMatchObject({
      availableSeats: 1,
      offeredSeats: 2,
    });

    await takeSeat('sara');
    expect(await foundTrip()).toBeUndefined();
  });

  // Con más de MAX_CANDIDATES viajes cerca, los que no pueden llegar a la hora
  // no ocupan el sitio de los que sí: 11 conductores pasan justo por la
  // dirección del pasajero, pero llegan más de una hora antes; el viaje que
  // encaja pasa algo más lejos y tiene que salir igual
  it('keeps the trip that arrives on time when many closer ones arrive too early', async () => {
    const earlyDeparture = new Date(departureAt.getTime() - 80 * MINUTES);
    const earlyDrivers = [
      'ana',
      'bruno',
      'carla',
      'diego',
      'eva',
      'fran',
      'gema',
      'hugo',
      'ines',
      'jaime',
      'karen',
    ];
    for (const [i, name] of earlyDrivers.entries()) {
      const token = await tokenFor(name, ['driver']);
      await api('put', '/users/me/driver-declaration', token).expect(200);
      const vehicle = await api('post', '/vehicles', token)
        .send({
          plate: `${8800 + i}KLM`,
          capacity: 3,
          brand: 'Seat',
          model: 'Ibiza',
          color: 'blue',
          engine: 'other',
          declarationVersion: '1.1',
        })
        .expect(201);
      await api('post', '/trips', token)
        .send({
          originName: 'En el camino',
          destinationName: 'Campus UAL',
          vehicleId: (vehicle.body as { id: string }).id,
          origin: ON_THE_WAY,
          destination: campusLocation,
          departureAt: earlyDeparture,
          offeredSeats: 2,
          maxDetourM: 500,
        })
        .expect(201);
    }

    // Con el margen por defecto (±20 min)
    const response = await search({ marginMin: undefined }).expect(200);

    const ids = (response.body as TripMatchBody[]).map(({ id }) => id);
    expect(ids).toContain(tripId);
    // Registra a 11 conductores: tarda más que el límite por defecto
  }, 60_000);

  it('returns offered seats and the driver completed-trip count', async () => {
    await dataSource.query(
      `UPDATE trips
       SET status = 'finished',
           departure_at = now() - interval '1 hour',
           started_at = now() - interval '1 hour'
       WHERE id = $1`,
      [tripId],
    );
    const nextTrip = await api('post', '/trips', driverToken)
      .send({
        originName: 'Roquetas de Mar',
        destinationName: 'Campus UAL',
        vehicleId,
        origin: ALMERIA_CENTRE,
        destination: campusLocation,
        departureAt,
        offeredSeats: 3,
        maxDetourM: 500,
      })
      .expect(201);

    const response = await search().expect(200);
    const match = (response.body as TripMatchBody[]).find(
      ({ id }) => id === (nextTrip.body as { id: string }).id,
    );

    expect(match).toMatchObject({
      driver: { tripCount: 1 },
      availableSeats: 3,
      offeredSeats: 3,
    });
  });

  it('includes the driver average after three published reviews', async () => {
    await dataSource.query(
      `UPDATE driver_profiles
       SET average_rating = 4.8, rating_count = 3
       WHERE user_id = (SELECT id FROM users WHERE email = $1)`,
      [`${EMAIL_PREFIX}lucia@ual.es`],
    );

    const matches = (await search().expect(200)).body as TripMatchBody[];
    const match = matches.find(({ id }) => id === tripId);

    expect(match?.driver.rating).toBe(4.8);
  });

  it('rejects an unknown parking and invalid searches', async () => {
    const notFound = await search({ parkingId: 'p99' }).expect(404);
    expect((notFound.body as { code: string }).code).toBe(
      'CAMPUS_PARKING_NOT_FOUND',
    );
    await search({ direction: 'sideways' }).expect(400);
    // El rango de horas, de 5 min a 3 h
    await search({ rangeMin: 2 }).expect(400);
    await search({ rangeMin: 240 }).expect(400);
  });
});
