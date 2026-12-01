import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { PassengerDrivesThenError } from '../src/modules/requests/errors/passenger-drives-then.error';
import { RequestOverlapsOwnTripError } from '../src/modules/requests/errors/request-overlaps-own-trip.error';
import { RequestsService } from '../src/modules/requests/requests.service';
import { TripOverlapsSeatError } from '../src/modules/trips/errors/trip-overlaps-seat.error';
import { TripsService } from '../src/modules/trips/trips.service';
import { UsersService } from '../src/modules/users/users.service';
import { VehiclesService } from '../src/modules/users/vehicles.service';
import { deleteTestUsers } from './support/cleanup';

// Nadie va de pasajero y conduce a la vez: publicar, pedir plaza y aceptar
// comprueban el calendario de los dos papeles (contra la base de datos real).
// Los usuarios llevan el prefijo EMAIL_PREFIX y se borran en afterEach
const EMAIL_PREFIX = 'role-overlap-test-';
const UAL_CAMPUS = { type: 'Point' as const, coordinates: [-2.4058, 36.8297] };
const ALMERIA_CENTRE = {
  type: 'Point' as const,
  coordinates: [-2.4637, 36.8381],
};
const HOUR_MS = 60 * 60 * 1000;

describe('Role schedule overlap (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let requestsService: RequestsService;
  let tripsService: TripsService;
  let usersService: UsersService;
  let plateNumber = 9800;
  // Mañana a esta hora: los dos viajes de cada prueba salen a la vez
  let departureAt: Date;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);
    requestsService = app.get(RequestsService);
    tripsService = app.get(TripsService);
    usersService = app.get(UsersService);
  });

  beforeEach(() => {
    departureAt = new Date(Date.now() + 24 * HOUR_MS);
  });

  afterEach(async () => {
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
  });

  afterAll(async () => {
    await app.close();
  });

  // Conductor y pasajero, con su vehículo listo para publicar
  async function createDriver(name: string): Promise<string> {
    const user = await usersService.createWithProfiles({
      firstName: name,
      lastName: 'Prueba',
      email: `${EMAIL_PREFIX}${name}@ual.es`,
      passwordHash: 'hash',
      profiles: ['driver', 'passenger'],
    });
    await usersService.declareDriverLicense(user.id);
    return user.id;
  }

  async function publish(
    driverId: string,
    at: Date = departureAt,
  ): Promise<string> {
    plateNumber += 1;
    const vehicle = await app.get(VehiclesService).register(driverId, {
      plate: `${plateNumber}BCD`,
      capacity: 4,
      brand: 'Seat',
      model: 'Ibiza',
      color: 'blue',
      engine: 'hybrid',
    });
    const { trip } = await tripsService.publish(driverId, {
      vehicleId: vehicle.id,
      origin: ALMERIA_CENTRE,
      destination: UAL_CAMPUS,
      departureAt: at,
      offeredSeats: 2,
    });
    return trip.id;
  }

  it('does not let a passenger with an accepted seat publish a trip at that time', async () => {
    const dan = await createDriver('dan');
    const pia = await createDriver('pia');
    const danTrip = await publish(dan);
    const { request } = await requestsService.request(pia, danTrip);
    await requestsService.accept(dan, request.id);

    await expect(publish(pia)).rejects.toBeInstanceOf(TripOverlapsSeatError);
    // Tres horas después ya no se cruzan
    await expect(
      publish(pia, new Date(departureAt.getTime() + 3 * HOUR_MS)),
    ).resolves.toEqual(expect.any(String));
  });

  it('lets a passenger with only a pending request publish at that time', async () => {
    const dan = await createDriver('dan');
    const pia = await createDriver('pia');
    const danTrip = await publish(dan);
    await requestsService.request(pia, danTrip);

    await expect(publish(pia)).resolves.toEqual(expect.any(String));
  });

  it('does not let a driver request a seat on a trip that overlaps their own', async () => {
    const dan = await createDriver('dan');
    const pia = await createDriver('pia');
    const danTrip = await publish(dan);
    await publish(pia);

    await expect(requestsService.request(pia, danTrip)).rejects.toBeInstanceOf(
      RequestOverlapsOwnTripError,
    );
  });

  it('does not let the driver accept a passenger who now drives at that time', async () => {
    const dan = await createDriver('dan');
    const pia = await createDriver('pia');
    const danTrip = await publish(dan);
    const { request } = await requestsService.request(pia, danTrip);
    await publish(pia);

    await expect(
      requestsService.accept(dan, request.id),
    ).rejects.toBeInstanceOf(PassengerDrivesThenError);
  });
});
