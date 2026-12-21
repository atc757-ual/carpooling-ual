import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Point } from 'typeorm';
import { REQUEST_STATUSES } from '../request-status';
import type { DropOffActor, RequestStatus } from '../request-status';

// Tabla requests: la solicitud de plaza de un pasajero en un viaje (RF-08).
// Se llama SeatRequest y no Request para no confundirla con la petición HTTP
// (Request de Express). La base de datos impide que un pasajero tenga dos
// solicitudes vivas (pendiente o aceptada) en el mismo viaje
@Entity('requests')
export class SeatRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Solo los ids, sin relaciones con entidades de otros módulos (fronteras);
  // las claves foráneas sí están en la base de datos
  @Column({ name: 'trip_id', type: 'uuid' })
  tripId: string;

  @Column({ name: 'passenger_id', type: 'uuid' })
  passengerId: string;

  // Datos de ruta de la persona; null en solicitudes creadas por clientes
  // anteriores a la pantalla de detalle
  @Column({
    name: 'pickup_location',
    type: 'geography',
    spatialFeatureType: 'Point',
    srid: 4326,
    nullable: true,
  })
  pickupLocation: Point | null;

  @Column({ name: 'pickup_name', type: 'varchar', length: 160, nullable: true })
  pickupName: string | null;

  // En la vuelta del campus, dónde se baja (la dirección que buscó): solo la
  // ven el conductor y el propio pasajero. null en la ida y en las solicitudes
  // anteriores
  @Column({
    name: 'dropoff_location',
    type: 'geography',
    spatialFeatureType: 'Point',
    srid: 4326,
    nullable: true,
  })
  dropoffLocation: Point | null;

  @Column({
    name: 'dropoff_name',
    type: 'varchar',
    length: 160,
    nullable: true,
  })
  dropoffName: string | null;

  // La parada en la que sube, en un viaje con recogida en puntos: el punto y
  // el nombre de recogida copian los de la parada
  @Column({ name: 'stop_id', type: 'uuid', nullable: true })
  stopId: string | null;

  @Column({ name: 'direction', type: 'varchar', length: 16, nullable: true })
  direction: 'to-campus' | 'from-campus' | null;

  @Column({ name: 'pickup_at', type: 'timestamptz', nullable: true })
  pickupAt: Date | null;

  @CreateDateColumn({ name: 'requested_at', type: 'timestamptz' })
  requestedAt: Date;

  // RF-24: prioridad del pasajero afectado por la cancelación de un viaje en
  // curso; se copia de su perfil al crear la solicitud
  // Plazas que pide (de 1 a 4): al aceptarla se restan todas del viaje
  @Column({ type: 'smallint', default: 1 })
  seats: number;

  @Column({ name: 'is_priority', type: 'boolean', default: false })
  isPriority: boolean;

  @Column({
    type: 'enum',
    enum: REQUEST_STATUSES,
    enumName: 'request_status',
    default: 'pending',
  })
  status: RequestStatus;

  @Column({ name: 'answered_at', type: 'timestamptz', nullable: true })
  answeredAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({
    name: 'rejection_reason',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  rejectionReason: string | null;

  // La plaza aceptada de un viaje con retraso que esta solicitud sustituye:
  // se cancela al aceptarse esta (el pasajero no se queda sin plaza)
  @Column({ name: 'replaces_request_id', type: 'uuid', nullable: true })
  replacesRequestId: string | null;

  @Column({ name: 'board_code', type: 'varchar', length: 4, nullable: true })
  boardCode: string | null;

  @Column({ name: 'boarded_at', type: 'timestamptz', nullable: true })
  boardedAt: Date | null;

  // Cierre por pasajero: cuándo se bajó y quién lo marcó (el conductor con
  // «Ha bajado», el pasajero con «He llegado» o el sistema al cerrar el viaje)
  @Column({ name: 'dropped_off_at', type: 'timestamptz', nullable: true })
  droppedOffAt: Date | null;

  @Column({
    name: 'dropped_off_by',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  droppedOffBy: DropOffActor | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
