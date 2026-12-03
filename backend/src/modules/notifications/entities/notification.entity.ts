import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Tipos de aviso (tipo notification_type de las migraciones AddNotifications y
// AddTripStartedNotification).
// Las reglas son fijas (RF-19): quién recibe cada uno lo decide el módulo
// donde ocurre el cambio
export const NOTIFICATION_TYPES = [
  'request_received',
  // Con la aceptación automática: el pasajero ya tiene la plaza
  'passenger_joined',
  'request_accepted',
  'request_rejected',
  'request_cancelled',
  'request_conflict_cancelled',
  'trip_cancelled',
  'passenger_left',
  'trip_started',
  'incident_reported',
  'review_requested',
  'request_expired',
  'passenger_no_show',
  // Al pasajero, cuando se cierra su plaza: puede valorar al conductor
  'trip_completed',
  // Recordatorios al conductor: solicitudes por responder antes del corte y
  // iniciar el viaje a la hora de salida
  'pending_requests_reminder',
  'trip_start_reminder',
  // El viaje llegó al corte sin pasajeros y se cerró
  'trip_expired',
  // Nadie terminó el viaje en curso: lo cerró el sistema 1 h después de la
  // llegada estimada (al conductor)
  'trip_auto_finished',
  // El conductor ha pasado el viaje a otro coche (a los pasajeros aceptados:
  // es como lo reconocen al recogerlos)
  'trip_vehicle_changed',
  // El gemelo estima que el conductor llegará tarde a su recogida (al
  // pasajero, una sola vez por viaje)
  'trip_delayed',
  // El curso de una incidencia, a quien la registró: registrada, alguien la
  // está revisando y atendida (con la resolución)
  'incident_received',
  'incident_in_review',
  'incident_reviewed',
  // A los administradores: una incidencia registrada que nadie ha cogido en
  // 24 h (una sola vez)
  'incident_reminder',
  'terms_updated',
  'privacy_updated',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

// Los avisos de una incidencia: llevan el viaje y la incidencia, sin
// solicitud (migración AddIncidentProgressNotifications)
export const INCIDENT_NOTIFICATION_TYPES: readonly NotificationType[] = [
  'incident_reported',
  'incident_received',
  'incident_in_review',
  'incident_reviewed',
  'incident_reminder',
];

// Un cambio menor en las condiciones o la política (no hay que aceptarlo):
// no es de un viaje, sino de una versión de un documento legal
export const LEGAL_NOTIFICATION_TYPES = [
  'terms_updated',
  'privacy_updated',
] as const;
export type LegalNotificationType = (typeof LEGAL_NOTIFICATION_TYPES)[number];
export type TripNotificationType = Exclude<
  NotificationType,
  LegalNotificationType
>;

// Tabla notifications: un aviso dentro de la aplicación para un usuario
// (RF-19, CU-11). Sin texto: solo el tipo y sus referencias
@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Solo los ids, sin relaciones con entidades de otros módulos (fronteras);
  // las claves foráneas sí están en la base de datos
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({
    type: 'enum',
    enum: NOTIFICATION_TYPES,
    enumName: 'notification_type',
  })
  type: NotificationType;

  // El viaje: en todos salvo los de un documento legal
  @Column({ name: 'trip_id', type: 'uuid', nullable: true })
  tripId: string | null;

  // La versión publicada: solo en terms_updated y privacy_updated
  @Column({ name: 'legal_document_id', type: 'uuid', nullable: true })
  legalDocumentId: string | null;

  // Su número («1.4»), con el que se avisa (la versión publicada no cambia)
  @Column({
    name: 'legal_document_version',
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  legalDocumentVersion: string | null;

  // La solicitud: en todos los avisos salvo el de una incidencia
  @Column({ name: 'request_id', type: 'uuid', nullable: true })
  requestId: string | null;

  // La incidencia: solo en los avisos de una incidencia
  @Column({ name: 'incident_id', type: 'uuid', nullable: true })
  incidentId: string | null;

  // En el incident_reported de un administrador, el nombre de pila de otro
  // que la está revisando («Lo está revisando Ana»). Va copiado: este módulo
  // no puede usar users (users depende de él)
  @Column({ name: 'reviewer_name', type: 'text', nullable: true })
  reviewerName: string | null;

  // Cuándo se leyó; null mientras no se ha leído
  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
