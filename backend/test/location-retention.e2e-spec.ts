import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { EventsService } from '../src/events/events.service';

// Conservación de las ubicaciones en los eventos (RGPD, minimización): a las
// 24 h de cerrarse un viaje se vacían, sin borrar filas, y sus km se quedan
// en el evento que lo cerró. Eventos propios del test, que se borran al final
describe('Location retention in events (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let events: EventsService;
  const tripId = randomUUID();
  const requestId = randomUUID();
  const point = { type: 'Point', coordinates: [-2.46, 36.83] };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    events = app.get(EventsService);
  });

  afterAll(async () => {
    await dataSource.query(
      'DELETE FROM events WHERE source_entity_id = ANY($1)',
      [[tripId, requestId]],
    );
    await app.close();
  });

  async function payloadsOf(): Promise<Record<string, unknown>[]> {
    const rows: { payload: Record<string, unknown> }[] = await dataSource.query(
      `SELECT payload FROM events WHERE source_entity_id = ANY($1)
        ORDER BY sequence`,
      [[tripId, requestId]],
    );
    return rows.map(({ payload }) => payload);
  }

  it('empties the locations of a trip closed long ago and keeps its km', async () => {
    const trip = {
      origin: point,
      destination: point,
      originName: 'Calle Falsa, 1',
      destinationName: 'Campus',
      stops: [{ id: 's-1', name: 'Plaza', location: point }],
      status: 'published',
    };
    await dataSource.transaction(async (manager) => {
      await events.record(manager, {
        type: 'trip.published',
        sourceEntityId: tripId,
        payload: trip,
      });
      await events.record(manager, {
        type: 'request.accepted',
        sourceEntityId: requestId,
        payload: { tripId, pickupLocation: point, status: 'accepted' },
      });
      await events.record(manager, {
        type: 'trip.position_updated',
        sourceEntityId: tripId,
        payload: { position: point, remainingKm: 3 },
      });
      await events.record(manager, {
        type: 'trip.finished',
        sourceEntityId: tripId,
        payload: { ...trip, status: 'finished' },
      });
    });
    const before = await payloadsOf();

    // Aún dentro de las 24 h: no le toca
    expect(
      await events.listTripsToRedact(new Date(Date.now() - 60_000)),
    ).not.toContain(tripId);
    const toRedact = await events.listTripsToRedact(
      new Date(Date.now() + 60_000),
    );
    expect(toRedact).toContain(tripId);

    const at = new Date('2026-11-29T03:30:00Z');
    await events.redactTripLocations([{ tripId, travelledKm: 7.25 }], at);
    const [published, accepted, position, finished] = await payloadsOf();

    expect(before).toHaveLength(4);
    expect(published).toMatchObject({
      origin: null,
      destination: null,
      originName: null,
      destinationName: null,
      stops: [],
      status: 'published',
    });
    expect(accepted).toMatchObject({
      pickupLocation: null,
      status: 'accepted',
    });
    expect(position).toMatchObject({ position: null, remainingKm: 3 });
    expect(finished).toMatchObject({
      origin: null,
      status: 'finished',
      travelledKm: 7.25,
      locationsRedactedAt: at.toISOString(),
    });
    // Ya vaciado, no vuelve a salir
    expect(
      await events.listTripsToRedact(new Date(Date.now() + 60_000)),
    ).not.toContain(tripId);
  });
});
