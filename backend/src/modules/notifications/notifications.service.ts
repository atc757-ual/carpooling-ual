import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import { Page, PageRequest } from '../../shared/pagination/page';
import {
  INCIDENT_NOTIFICATION_TYPES,
  LEGAL_NOTIFICATION_TYPES,
  Notification,
  type LegalNotificationType,
  type TripNotificationType,
} from './entities/notification.entity';
import { NotificationNotFoundError } from './errors/notification-not-found.error';
import { PushService } from '../push/push.service';
import { toPushMessage } from './notification-pushes';
import type { NotificationCategory } from './dto/list-notifications-query.dto';

// Qué se avisa: el tipo y a qué se refiere. Los de un viaje llevan el viaje
// (la base de datos exige la incidencia en incident_reported y la solicitud en
// los demás); los de un documento legal, solo la versión publicada
export type NotificationContent =
  | {
      type: TripNotificationType;
      tripId: string;
      requestId?: string;
      incidentId?: string;
    }
  | {
      type: LegalNotificationType;
      legalDocumentId: string;
      legalDocumentVersion: string;
    };

// Avisos dentro de la aplicación (RF-19, CU-11). Los crean los módulos donde
// ocurre cada cambio (solicitudes, viajes, incidencias), que son los que saben
// quién lo hizo y a quién avisar; este módulo no depende de ninguno de ellos
@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationsRepository: Repository<Notification>,
    private readonly push: PushService,
  ) {}

  // Avisa a varios usuarios con el manager de la transacción del cambio: si
  // el cambio se deshace, el aviso también. Cada destinatario, una sola vez.
  // Los importantes de un viaje van además por push (al confirmarse)
  async notify(
    manager: EntityManager,
    recipientIds: readonly string[],
    content: NotificationContent,
  ): Promise<void> {
    const recipients = [...new Set(recipientIds)];
    if (recipients.length === 0) {
      return;
    }
    const references = toReferences(content);
    const push = toPushMessage(content);
    if (push) {
      this.push.queue(manager, recipients, push);
    }
    await manager.insert(
      Notification,
      recipients.map((userId) => ({
        userId,
        type: content.type,
        ...references,
      })),
    );
  }

  // Si ya se le dio ese aviso de ese viaje (los recordatorios, una sola vez)
  hasNotified(
    manager: EntityManager,
    {
      userId,
      type,
      tripId,
    }: { userId: string; type: TripNotificationType; tripId: string },
  ): Promise<boolean> {
    return manager.existsBy(Notification, { userId, type, tripId });
  }

  // De esas solicitudes, las que recibieron ese aviso (p. ej. trip_delayed,
  // para el informe de calibración del gemelo)
  async requestsNotified(
    type: TripNotificationType,
    requestIds: readonly string[],
  ): Promise<Set<string>> {
    if (requestIds.length === 0) {
      return new Set();
    }
    const notices = await this.notificationsRepository.find({
      select: { requestId: true },
      where: { type, requestId: In([...requestIds]) },
    });
    return new Set(
      notices.flatMap(({ requestId }) => (requestId ? [requestId] : [])),
    );
  }

  // Un recordatorio al conductor de cada viaje, una sola vez por viaje (los
  // que ya lo tienen se saltan). Uno tras otro en la misma transacción;
  // devuelve a cuántos se ha avisado
  notifyTripDriversOnce(
    manager: EntityManager,
    trips: readonly { id: string; driverId: string }[],
    type: TripNotificationType,
  ): Promise<number> {
    return trips.reduce<Promise<number>>(async (previous, trip) => {
      const notified = await previous;
      const alreadyNotified = await this.hasNotified(manager, {
        userId: trip.driverId,
        type,
        tripId: trip.id,
      });
      if (alreadyNotified) {
        return notified;
      }
      await this.notify(manager, [trip.driverId], { type, tripId: trip.id });
      return notified + 1;
    }, Promise.resolve(0));
  }

  // Si ya se dio ese aviso de esa incidencia a alguien (el recordatorio a los
  // administradores, una sola vez)
  hasIncidentNotice(
    manager: EntityManager,
    type: TripNotificationType,
    incidentId: string,
  ): Promise<boolean> {
    return manager.existsBy(Notification, { type, incidentId });
  }

  // Un administrador coge una incidencia (reviewerName) o la suelta (null):
  // el aviso de incident_reported de los demás dice quién la revisa y, al
  // cogerla, deja de estar pendiente de leer. Al soltarla no vuelve a estar
  // sin leer, para no molestar
  async setIncidentReviewer(
    manager: EntityManager,
    incidentId: string,
    {
      reviewerId,
      reviewerName,
    }: { reviewerId: string; reviewerName: string | null },
  ): Promise<void> {
    // Son los avisos de todos los administradores: se bloquean primero en el
    // orden de su id, como cualquier otra operación sobre varios a la vez, para
    // no cruzarse con ella (deadlock)
    const others = await manager.find(Notification, {
      select: { id: true },
      where: {
        type: 'incident_reported',
        incidentId,
        userId: Not(reviewerId),
      },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    if (others.length === 0) {
      return;
    }
    const ids = In(others.map(({ id }) => id));
    await manager.update(Notification, { id: ids }, { reviewerName });
    if (reviewerName !== null) {
      await manager.update(
        Notification,
        { id: ids, readAt: IsNull() },
        { readAt: new Date() },
      );
    }
  }

  // Mis avisos, los más recientes primero; con isRead, solo los leídos o los
  // no leídos (el total de los no leídos es el contador del frontend)
  async listForUser(
    userId: string,
    isRead: boolean | undefined,
    page: PageRequest & { category?: NotificationCategory },
  ): Promise<Page<Notification>> {
    const where: FindOptionsWhere<Notification> = { userId };
    if (page.category === 'account') {
      where.type = In([...LEGAL_NOTIFICATION_TYPES]);
    } else if (page.category === 'incident') {
      where.type = In([...INCIDENT_NOTIFICATION_TYPES]);
    } else if (page.category === 'travel') {
      where.type = In([
        'request_received',
        'passenger_joined',
        'request_accepted',
        'request_rejected',
        'request_cancelled',
        'request_conflict_cancelled',
        'trip_cancelled',
        'passenger_left',
        'trip_started',
        'review_requested',
        'request_expired',
        'passenger_no_show',
        'trip_completed',
        'trip_auto_finished',
        'trip_vehicle_changed',
      ]);
    }
    if (isRead !== undefined) {
      where.readAt = isRead ? Not(IsNull()) : IsNull();
    }
    const [items, total] = await this.notificationsRepository.findAndCount({
      where,
      order: { createdAt: 'DESC', id: 'ASC' },
      skip: page.offset,
      take: page.limit,
    });
    return { items, total };
  }

  // Marca un aviso propio como leído. Si ya lo estaba, conserva la fecha de
  // la primera lectura
  async markRead(userId: string, id: string): Promise<Notification> {
    const notification = await this.notificationsRepository.findOneBy({
      id,
      userId,
    });
    if (notification === null) {
      throw new NotificationNotFoundError(id);
    }
    if (notification.readAt === null) {
      notification.readAt = new Date();
      await this.notificationsRepository.update(id, {
        readAt: notification.readAt,
      });
    }
    return notification;
  }

  // Marca como leídos todos mis avisos pendientes de leer
  async markAllRead(userId: string): Promise<void> {
    await this.notificationsRepository.update(
      { userId, readAt: IsNull() },
      { readAt: new Date() },
    );
  }
}

// Las referencias de cada aviso: las de un viaje o la versión de un documento
function toReferences(
  content: NotificationContent,
): Pick<
  Notification,
  | 'tripId'
  | 'requestId'
  | 'incidentId'
  | 'legalDocumentId'
  | 'legalDocumentVersion'
> {
  if ('legalDocumentId' in content) {
    return {
      tripId: null,
      requestId: null,
      incidentId: null,
      legalDocumentId: content.legalDocumentId,
      legalDocumentVersion: content.legalDocumentVersion,
    };
  }
  return {
    tripId: content.tripId,
    requestId: content.requestId ?? null,
    incidentId: content.incidentId ?? null,
    legalDocumentId: null,
    legalDocumentVersion: null,
  };
}
