import { DEMO_DATABASE_NAME } from './demo-env';
import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../app.module';
import { SeatRequest } from '../modules/requests/entities/seat-request.entity';
import { RequestsService } from '../modules/requests/requests.service';
import { TripPositionsService } from '../modules/tracking/trip-positions.service';
import { Trip } from '../modules/trips/entities/trip.entity';
import { TripsService } from '../modules/trips/trips.service';
import { UsersService } from '../modules/users/users.service';
import { LIVE_DRIVER_EMAIL, pointsAlong, type LngLat } from './demo-plan';

// npm run demo:drive -- [--step=200] [--interval=3]
// Pone en marcha el viaje de hoy de la demo y mueve el coche por su ruta,
// como haría el móvil del conductor:
//   1. acepta las solicitudes pendientes (la de la pasajera que graba);
//   2. adelanta la salida a dentro de un minuto, solo en la base de la demo
//      (la plataforma no deja publicar con menos de 30 minutos ni iniciar antes
//      de 10 minutos de la salida);
//   3. inicia el viaje y manda una posición cada --interval segundos,
//      avanzando --step metros por la ruta de OSRM, hasta el destino.
// Con el viaje ya en marcha, solo sigue moviendo el coche. Solo para desarrollo.

const MINUTE_MS = 60_000;
const ACTIVE_STATUSES = ['published', 'confirmed', 'in_progress'] as const;

function readOptions(): { stepM: number; intervalS: number } {
  const { values } = parseArgs({
    options: {
      step: { type: 'string', default: '200' },
      interval: { type: 'string', default: '3' },
    },
  });
  const stepM = Number(values.step);
  const intervalS = Number(values.interval);
  if (
    Number.isNaN(stepM) ||
    Number.isNaN(intervalS) ||
    stepM <= 0 ||
    intervalS < 3
  ) {
    throw new Error('Use --step greater than 0 and --interval of 3 or more');
  }
  return { stepM, intervalS };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function drive(): Promise<void> {
  const { stepM, intervalS } = readOptions();
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const dataSource = app.get(DataSource);
    const trips = app.get(TripsService);
    const requests = app.get(RequestsService);
    const positions = app.get(TripPositionsService);

    const driver = await app.get(UsersService).findByEmail(LIVE_DRIVER_EMAIL);
    if (driver === null) {
      throw new Error(
        `No demo driver in ${DEMO_DATABASE_NAME}: run demo:setup`,
      );
    }
    const trip = await dataSource.getRepository(Trip).findOne({
      where: { driverId: driver.id, status: In([...ACTIVE_STATUSES]) },
      order: { departureAt: 'ASC' },
    });
    if (trip === null) {
      throw new Error('The demo trip is not active: run demo:setup again');
    }

    if (trip.status !== 'in_progress') {
      const pending = await dataSource
        .getRepository(SeatRequest)
        .findBy({ tripId: trip.id, status: 'pending' });
      for (const request of pending) {
        await requests.accept(driver.id, request.id);
        process.stdout.write('Solicitud aceptada.\n');
      }
      await moveDepartureToNow(dataSource, trip);
      await trips.start(driver.id, trip.id);
      process.stdout.write('Viaje iniciado.\n');
    }

    const { route } = await trips.getRoute(trip.id);
    const path = route.geometry.coordinates as LngLat[];
    const points = pointsAlong(path, stepM);
    for (const [index, coordinates] of points.entries()) {
      const saved = await positions.report(driver.id, trip.id, {
        type: 'Point',
        coordinates,
      });
      process.stdout.write(
        `Posición ${index + 1}/${points.length}: faltan ${saved.remainingKm.toFixed(1)} km, ${saved.remainingMin} min\n`,
      );
      if (index < points.length - 1) {
        await sleep(intervalS * 1000);
      }
    }
    process.stdout.write(
      'Ha llegado. Termina el viaje desde la app del conductor.\n',
    );
  } finally {
    // Los avisos y correos se procesan en segundo plano: se les da un momento
    // antes de cerrar la conexión
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await app.close();
  }
}

// La salida (y la hora de recogida de cada plaza) pasan a dentro de un
// minuto, con el mismo desfase para todas
async function moveDepartureToNow(
  dataSource: DataSource,
  trip: Trip,
): Promise<void> {
  const shiftMs = trip.departureAt.getTime() - (Date.now() + MINUTE_MS);
  if (shiftMs <= 0) {
    return;
  }
  const shift = `${Math.round(shiftMs / 1000)} seconds`;
  await dataSource.transaction(async (manager) => {
    await manager.query(
      `UPDATE trips SET departure_at = departure_at - $2::interval WHERE id = $1`,
      [trip.id, shift],
    );
    await manager.query(
      `UPDATE requests SET pickup_at = pickup_at - $2::interval
       WHERE trip_id = $1 AND pickup_at IS NOT NULL`,
      [trip.id, shift],
    );
  });
}

drive().catch((error: unknown) => {
  process.stderr.write(`Demo drive failed: ${String(error)}\n`);
  process.exitCode = 1;
});
