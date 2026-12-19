import { DEMO_DATABASE_NAME, MAINTENANCE_DATABASE_URL } from './demo-env';
import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { hash } from 'bcryptjs';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import dataSource from '../database/data-source';
import { BCRYPT_COST } from '../modules/auth/auth.service';
import { CampusParking } from '../modules/places/entities/campus-parking.entity';
import { RequestsService } from '../modules/requests/requests.service';
import { SettingsService } from '../modules/settings/settings.service';
import { TripsService } from '../modules/trips/trips.service';
import type { ProfileType } from '../modules/users/profile-type';
import { UsersService } from '../modules/users/users.service';
import { VehiclesService } from '../modules/users/vehicles.service';
import {
  CAMPUS_LOCALITY,
  DEFAULT_DEMO_DRIVERS,
  DEMO_ADMIN,
  DEMO_PASSENGER,
  DEMO_LOGIN_KEY,
  DEMO_RIDER,
  LIVE_DRIVER_EMAIL,
  LIVE_DRIVER_INDEX,
  LIVE_TRIP_LEAD_MIN,
  MAX_DEMO_DRIVERS,
  LIVE_TRIP_PARKING_INDEX,
  LIVE_TRIP_PLACE,
  MEETING_POINT_ADDRESS,
  demoDrivers,
  demoPlate,
  atMinute,
  demoDriverPlans,
  demoStart,
  demoWeekdays,
  localDate,
  type DemoPerson,
  type DemoPlace,
} from './demo-plan';

// npm run demo:setup -- [--drivers=1000] [--start=AAAA-MM-DD]
// Crea desde cero la base de datos de la demo (carpooling_demo) con las
// migraciones y la siembra con los servicios de la app, como lo haría ella:
// los conductores con su vehículo y su ida y vuelta de 1 a 4 de 5 días
// laborables desde --start (mañana si no se indica), con «publicar varios
// días» como lo haría un usuario; la pasajera con la que se graba y un viaje de hoy, con un pasajero, listo para
// demo:drive. Un viaje que la app no acepta (fuera de la zona de servicio,
// por ejemplo) se salta y se cuenta.
// La base de datos normal no se toca. Solo para desarrollo.

const MINUTE_MS = 60_000;

async function recreateDatabase(): Promise<void> {
  const maintenance = new DataSource({
    type: 'postgres',
    url: MAINTENANCE_DATABASE_URL,
  });
  await maintenance.initialize();
  try {
    // Cierra las conexiones que queden (un demo:dev abierto, por ejemplo)
    await maintenance.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [DEMO_DATABASE_NAME],
    );
    await maintenance.query(`DROP DATABASE IF EXISTS "${DEMO_DATABASE_NAME}"`);
    await maintenance.query(`CREATE DATABASE "${DEMO_DATABASE_NAME}"`);
  } finally {
    await maintenance.destroy();
  }
}

async function migrate(): Promise<void> {
  await dataSource.initialize();
  try {
    await dataSource.runMigrations();
  } finally {
    await dataSource.destroy();
  }
}

interface Seeder {
  users: UsersService;
  vehicles: VehiclesService;
  trips: TripsService;
  requests: RequestsService;
  settings: SettingsService;
  passwordHash: string;
}

function createPerson(
  seeder: Seeder,
  person: DemoPerson,
  profiles: ProfileType[],
): Promise<{ id: string }> {
  return seeder.users.createWithProfiles({
    ...person,
    passwordHash: seeder.passwordHash,
    profiles,
    isEmailVerified: true,
    termsAcceptedAt: new Date(),
  });
}

function readOptions(): { driverCount: number; start: Date } {
  const { values } = parseArgs({
    options: {
      drivers: { type: 'string', default: String(DEFAULT_DEMO_DRIVERS) },
      start: { type: 'string' },
    },
  });
  const driverCount = Number(values.drivers);
  if (
    !Number.isInteger(driverCount) ||
    driverCount < 1 ||
    driverCount > MAX_DEMO_DRIVERS
  ) {
    throw new Error(`Use --drivers between 1 and ${MAX_DEMO_DRIVERS}`);
  }
  return { driverCount, start: demoStart(new Date(), values.start) };
}

function progress(label: string, done: number, total: number): void {
  if (done % 100 === 0 || done === total) {
    process.stdout.write(`  ${label}: ${done}/${total}\n`);
  }
}

async function seed(
  seeder: Seeder,
  parkings: CampusParking[],
  driverCount: number,
  start: Date,
): Promise<void> {
  const drivers = demoDrivers(driverCount);
  const driverIds: string[] = [];
  const vehicleIds: string[] = [];
  for (const [index, driver] of drivers.entries()) {
    const { id } = await createPerson(seeder, driver, ['driver', 'passenger']);
    await seeder.users.declareDriverLicense(id);
    const vehicle = await seeder.vehicles.register(id, {
      ...driver.vehicle,
      plate: demoPlate(index),
    });
    driverIds.push(id);
    vehicleIds.push(vehicle.id);
    progress('Conductores', index + 1, drivers.length);
  }
  await createPerson(seeder, DEMO_PASSENGER, ['passenger']);
  const rider = await createPerson(seeder, DEMO_RIDER, ['passenger']);
  // Publicar varios días es un ajuste del panel: lo activa el administrador
  const admin = await seeder.users.createWithProfiles({
    ...DEMO_ADMIN,
    passwordHash: seeder.passwordHash,
    profiles: ['admin'],
    isEmailVerified: true,
    termsAcceptedAt: new Date(),
    isPrincipalAdmin: true,
  });
  await seeder.settings.update(admin.id, { multiDayPublishing: true });

  // Cada conductor publica de una vez su ida, su vuelta y los otros días
  const now = new Date();
  const days = demoWeekdays(start);
  const plans = demoDriverPlans(driverCount, parkings.length);
  const skipped = new Map<string, number>();
  let tripCount = 0;
  for (const [index, plan] of plans.entries()) {
    const { place } = plan;
    const parking = parkings[plan.parkingIndex];
    const [firstDay, ...otherDays] = plan.dayIndexes.map((i) => days[i]);
    try {
      await seeder.trips.publish(driverIds[plan.driverIndex], {
        vehicleId: vehicleIds[plan.driverIndex],
        offeredSeats: plan.seats,
        ...fromPlace(place),
        ...toParking(parking),
        arrivalAt: atMinute(firstDay, plan.arrivalMinute),
        returnTrip: {
          departureAt: atMinute(firstDay, plan.departureMinute),
          offeredSeats: plan.seats,
        },
        repeatDates: otherDays.map(localDate),
      });
      tripCount += plan.dayIndexes.length * 2;
    } catch (error) {
      const reason = error instanceof Error ? error.name : 'Error';
      skipped.set(reason, (skipped.get(reason) ?? 0) + 1);
    }
    progress('Publicaciones', index + 1, plans.length);
  }
  const skippedCount = [...skipped.values()].reduce((sum, n) => sum + n, 0);
  const skippedSummary = [...skipped]
    .map(([reason, n]) => reason + ' ' + n)
    .join(', ');

  // El viaje de hoy: de Aguadulce al campus, con Pablo ya aceptado
  const liveIndex = LIVE_DRIVER_INDEX;
  const live = await seeder.trips.publish(driverIds[liveIndex], {
    vehicleId: vehicleIds[liveIndex],
    offeredSeats: 3,
    ...fromPlace(LIVE_TRIP_PLACE),
    ...toParking(parkings[LIVE_TRIP_PARKING_INDEX]),
    departureAt: new Date(now.getTime() + LIVE_TRIP_LEAD_MIN * MINUTE_MS),
  });
  const request = await seeder.requests.request(rider.id, live.trip.id);
  await seeder.requests.accept(driverIds[liveIndex], request.request.id);

  process.stdout.write(
    [
      `Demo lista en la base de datos ${DEMO_DATABASE_NAME}:`,
      `  ${drivers.length} conductores y ${tripCount} viajes del ${localDate(days[0])} al ${localDate(days.at(-1)!)} (días laborables), más el viaje de hoy de ${drivers[liveIndex].firstName}.`,
      ...(skippedCount > 0
        ? [`  Publicaciones saltadas (la app no las acepta): ${skippedSummary}`]
        : []),
      '',
      `Para buscar: ${MEETING_POINT_ADDRESS}, ida al campus.`,
      '',
      `Contraseña de todas las cuentas: ${DEMO_LOGIN_KEY}`,
      `  Pasajera para grabar: ${DEMO_PASSENGER.email}`,
      `  Conductor del viaje de hoy: ${LIVE_DRIVER_EMAIL}`,
      `  Ya va en ese viaje: ${DEMO_RIDER.email}`,
      `  Administrador: ${DEMO_ADMIN.email}`,
      '',
      'Siguiente: para tu npm run dev y arranca npm run demo:dev.',
      '',
    ].join('\n'),
  );
}

function fromPlace(place: DemoPlace) {
  return {
    origin: point(place.location),
    originName: place.name,
    originLocality: place.locality,
  };
}

function toParking(parking: CampusParking) {
  return {
    destination: parking.location,
    destinationName: `Campus UAL · ${parking.name}`,
    destinationLocality: CAMPUS_LOCALITY,
  };
}

function point(coordinates: [number, number]) {
  return { type: 'Point' as const, coordinates };
}

async function setupDemo(): Promise<void> {
  const { driverCount, start } = readOptions();
  process.stdout.write(`Creando ${DEMO_DATABASE_NAME} desde cero...\n`);
  await recreateDatabase();
  await migrate();
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const parkings = await app
      .get(DataSource)
      .getRepository(CampusParking)
      .find({ where: { isActive: true }, order: { sortOrder: 'ASC' } });
    await seed(
      {
        users: app.get(UsersService),
        vehicles: app.get(VehiclesService),
        trips: app.get(TripsService),
        requests: app.get(RequestsService),
        settings: app.get(SettingsService),
        passwordHash: await hash(DEMO_LOGIN_KEY, BCRYPT_COST),
      },
      parkings,
      driverCount,
      start,
    );
  } finally {
    // Los avisos y correos se procesan en segundo plano: se les da un momento
    // antes de cerrar la conexión
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await app.close();
  }
}

setupDemo().catch((error: unknown) => {
  process.stderr.write(`Demo setup failed: ${String(error)}\n`);
  process.exitCode = 1;
});
