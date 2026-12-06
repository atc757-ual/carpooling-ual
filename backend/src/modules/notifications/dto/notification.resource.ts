import { ApiProperty } from '@nestjs/swagger';
import { incidentHref } from '../../incidents/dto/incident.resource';
import { requestHref } from '../../requests/dto/seat-request.resource';
import { tripHref } from '../../trips/dto/trip.resource';
import { legalDocumentHref } from '../../users/dto/legal-document.resource';
import { NOTIFICATION_TYPES } from '../entities/notification.entity';
import type {
  Notification,
  NotificationType,
} from '../entities/notification.entity';

// Enlace a lo que se refiere el aviso, para abrirlo desde el frontend
class NotificationLinkResource {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '/api/trips/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90' })
  href: string;
}

// La versión publicada de un documento legal: el enlace al documento vigente
// de ese tipo y su número, con el que se avisa
class NotificationLegalDocumentResource extends NotificationLinkResource {
  @ApiProperty({ example: '1.4' })
  version: string;
}

// Recurso TMF630 Notification: un aviso dentro de la aplicación (RF-19). Sin
// texto: el frontend compone la frase a partir del tipo. Sin href propio: no
// hay GET de un aviso suelto
export class NotificationResource {
  @ApiProperty({ enum: ['Notification'] })
  '@type': 'Notification';

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: NOTIFICATION_TYPES,
    description:
      'request_received (to the driver), passenger_joined (to the driver, when the trip accepts requests automatically), request_accepted, request_rejected, request_conflict_cancelled and trip_cancelled (to the passenger), request_cancelled and passenger_left (to the driver), trip_started (to the accepted passengers), review_requested (to the driver when a trip with passengers finishes), trip_completed (to the passenger when their seat is closed: they got off or the trip finished), trip_auto_finished (to the driver when the system closes a trip in progress that nobody finished), trip_vehicle_changed (to the accepted passengers when the driver moves the trip to another vehicle), trip_delayed (to a passenger when the digital twin estimates that the driver will be late for their pick-up), incident_reported (to the administrators), terms_updated and privacy_updated (to every active user after a minor change of a legal document)',
  })
  type: NotificationType;

  @ApiProperty({
    type: NotificationLinkResource,
    nullable: true,
    description: 'The trip; null in terms_updated and privacy_updated',
  })
  trip: NotificationLinkResource | null;

  @ApiProperty({
    type: NotificationLegalDocumentResource,
    nullable: true,
    description:
      'The published version and its number (its href is the current document of that type); only in terms_updated and privacy_updated',
  })
  legalDocument: NotificationLegalDocumentResource | null;

  @ApiProperty({
    type: NotificationLinkResource,
    nullable: true,
    description:
      'The seat request; null in the incident notifications and in review_requested for the driver',
  })
  request: NotificationLinkResource | null;

  @ApiProperty({
    type: NotificationLinkResource,
    nullable: true,
    description:
      'The incident; only in incident_reported, incident_received, incident_in_review, incident_reviewed and incident_reminder',
  })
  incident: NotificationLinkResource | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Ana',
    description:
      'In incident_reported: the given name of the administrator who is reviewing the incident, once another one takes it; null otherwise',
  })
  reviewerName: string | null;

  @ApiProperty()
  isRead: boolean;

  @ApiProperty({ format: 'date-time', nullable: true })
  readAt: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

// El documento que avisa una notificación de documento legal actualizado
function updatedLegalDocument(type: NotificationType): 'terms' | 'privacy' {
  return type === 'terms_updated' ? 'terms' : 'privacy';
}

export function toNotificationResource(
  notification: Notification,
): NotificationResource {
  const {
    tripId,
    requestId,
    incidentId,
    legalDocumentId,
    legalDocumentVersion,
    readAt,
  } = notification;
  return {
    '@type': 'Notification',
    id: notification.id,
    type: notification.type,
    trip: tripId === null ? null : { id: tripId, href: tripHref(tripId) },
    legalDocument:
      legalDocumentId === null
        ? null
        : {
            id: legalDocumentId,
            href: legalDocumentHref(updatedLegalDocument(notification.type)),
            version: legalDocumentVersion ?? '',
          },
    request:
      requestId === null
        ? null
        : { id: requestId, href: requestHref(requestId) },
    incident:
      incidentId === null
        ? null
        : { id: incidentId, href: incidentHref(incidentId) },
    reviewerName: notification.reviewerName,
    isRead: readAt !== null,
    readAt: readAt === null ? null : readAt.toISOString(),
    createdAt: notification.createdAt.toISOString(),
  };
}
