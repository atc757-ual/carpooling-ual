import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, MoreThan, Repository } from 'typeorm';
import { Page, PageRequest } from '../shared/pagination/page';
import type { DomainEventType } from './domain-event-type';
import { DomainEvent } from './entities/domain-event.entity';
import { EventNotFoundError } from './errors/event-not-found.error';
import { EVENT_VERSIONS } from './event-versions';

interface RecordEventInput {
  type: DomainEventType;
  sourceEntityId: string;
  payload: Record<string, unknown>;
}

// Cuántos eventos devuelve como mucho una lectura
export const MAX_EVENTS_PER_READ = 500;

// Un viaje cerrado cuyas ubicaciones se vacían, con los km que calculó el gemelo
export interface TripToRedact {
  tripId: string;
  travelledKm: number;
}

// Los eventos que cierran un viaje: el que guarda, al vaciar sus ubicaciones,
// los km recorridos y cuándo se vaciaron
const TRIP_CLOSING_EVENTS = ['trip.finished', 'trip.cancelled', 'trip.expired'];

// Registro de eventos con el patrón outbox: el evento se guarda con el
// "manager" de la transacción en curso, es decir, en la MISMA transacción que
// el cambio que describe. O se guardan los dos o ninguno: nunca hay un cambio
// sin su evento ni un evento de un cambio que se deshizo
@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(DomainEvent)
    private readonly eventsRepository: Repository<DomainEvent>,
  ) {}

  async record(
    manager: EntityManager,
    input: RecordEventInput,
  ): Promise<string> {
    const event = manager.create(DomainEvent, {
      id: randomUUID(),
      type: input.type,
      version: EVENT_VERSIONS[input.type],
      sourceEntityId: input.sourceEntityId,
      payload: input.payload,
    });
    await manager.save(event);
    return event.id;
  }

  // Los eventos posteriores a una secuencia, en orden: lo que lee el Gemelo
  // Digital (único consumidor) desde el último que procesó. La secuencia se
  // pone al guardar, no al confirmar: dos transacciones simultáneas pueden
  // confirmarse en otro orden, así que el consumidor debe volver a mirar los
  // huecos que encuentre antes de darlos por perdidos (docs/api/events.md)
  readAfter(
    sequence: number,
    limit = MAX_EVENTS_PER_READ,
  ): Promise<DomainEvent[]> {
    return this.eventsRepository.find({
      where: { sequence: MoreThan(sequence) },
      order: { sequence: 'ASC' },
      take: Math.min(Math.max(limit, 1), MAX_EVENTS_PER_READ),
    });
  }

  // Los últimos eventos para el panel (el más reciente primero), con filtro
  // opcional por tipo
  async list(
    filter: { type?: DomainEventType },
    page: PageRequest,
  ): Promise<Page<DomainEvent>> {
    const [items, total] = await this.eventsRepository.findAndCount({
      where: filter.type === undefined ? {} : { type: filter.type },
      order: { sequence: 'DESC' },
      skip: page.offset,
      take: page.limit,
    });
    return { items, total };
  }

  // Los eventos de varias entidades (p. ej. un viaje y sus solicitudes) en
  // el orden en que pasaron, como mucho MAX_EVENTS_PER_READ
  listBySources(sourceEntityIds: readonly string[]): Promise<DomainEvent[]> {
    return this.eventsRepository.find({
      where: { sourceEntityId: In([...sourceEntityIds]) },
      order: { sequence: 'ASC' },
      take: MAX_EVENTS_PER_READ,
    });
  }

  // Los viajes cerrados antes de cutoff con las ubicaciones aún en sus
  // eventos (como mucho MAX_EVENTS_PER_READ cada vez)
  async listTripsToRedact(cutoff: Date): Promise<string[]> {
    const rows: { tripId: string }[] = await this.eventsRepository.query(
      `SELECT DISTINCT source_entity_id AS "tripId" FROM events
        WHERE type = ANY($1) AND occurred_at < $2
          AND NOT payload ? 'locationsRedactedAt'
        LIMIT $3`,
      [TRIP_CLOSING_EVENTS, cutoff, MAX_EVENTS_PER_READ],
    );
    return rows.map(({ tripId }) => tripId);
  }

  // Conservación de las ubicaciones (RGPD, minimización): vacía las de los
  // eventos de unos viajes cerrados y de sus solicitudes (los extremos y sus
  // nombres, las paradas, las posiciones del conductor y los puntos de
  // recogida), todos a la vez en una transacción. No borra filas: el gemelo
  // reproduce todos los eventos al arrancar y se para ante un hueco en la
  // secuencia. Los km recorridos, que el gemelo saca de las posiciones, se
  // quedan en el evento que cerró cada viaje
  async redactTripLocations(
    trips: readonly TripToRedact[],
    redactedAt: Date,
  ): Promise<void> {
    if (trips.length === 0) {
      return;
    }
    const tripIds = trips.map(({ tripId }) => tripId);
    const kms = trips.map(({ travelledKm }) => travelledKm);
    await this.eventsRepository.manager.transaction(async (manager) => {
      await manager.query(
        `UPDATE events SET payload = payload || '{"origin": null, "destination": null,
            "originName": null, "destinationName": null, "originLocality": null,
            "destinationLocality": null, "stops": []}'::jsonb
          WHERE source_entity_id = ANY($1::uuid[]) AND type LIKE 'trip.%'
            AND type <> 'trip.position_updated' AND payload ? 'origin'`,
        [tripIds],
      );
      await manager.query(
        `UPDATE events SET payload = payload || '{"position": null}'::jsonb
          WHERE source_entity_id = ANY($1::uuid[]) AND type = 'trip.position_updated'`,
        [tripIds],
      );
      await manager.query(
        `UPDATE events SET payload = payload
            || '{"pickupLocation": null, "dropoffLocation": null}'::jsonb
          WHERE type LIKE 'request.%' AND payload->>'tripId' = ANY($1::text[])
            AND payload ? 'pickupLocation'`,
        [tripIds],
      );
      await manager.query(
        `UPDATE events SET payload = events.payload
            || jsonb_build_object('travelledKm', closed.km, 'locationsRedactedAt', $3::text)
          FROM unnest($1::uuid[], $2::numeric[]) AS closed(trip_id, km)
          WHERE events.source_entity_id = closed.trip_id AND events.type = ANY($4)`,
        [tripIds, kms, redactedAt.toISOString(), TRIP_CLOSING_EVENTS],
      );
    });
  }

  async get(eventId: string): Promise<DomainEvent> {
    const event = await this.eventsRepository.findOneBy({ id: eventId });
    if (event === null) {
      throw new EventNotFoundError(eventId);
    }
    return event;
  }
}
