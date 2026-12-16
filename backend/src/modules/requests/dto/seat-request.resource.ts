import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { API_PREFIX } from '../../../app.setup';
import { GeoPointDto } from '../../../shared/geo/geo-point.dto';
import { tripHref } from '../../trips/dto/trip.resource';
import { TravelPreferencesResource } from '../../users/dto/travel-preferences.resource';
import type { RequestView } from '../request-views.service';
import { DROP_OFF_ACTORS, REQUEST_STATUSES } from '../request-status';
import type { DropOffActor, RequestStatus } from '../request-status';

class SeatRequestTripResource {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '/api/trips/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90' })
  href: string;
}

class SeatRequestPassengerResource {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Mario', description: 'Given name only' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: 'headphones' })
  avatarKey: string | null;

  @ApiProperty({ type: TravelPreferencesResource })
  preferences: TravelPreferencesResource;
}

// Recurso TMF630 SeatRequest. Es una clase para que OpenAPI pueda describirlo
export class SeatRequestResource {
  @ApiProperty({ enum: ['SeatRequest'] })
  '@type': 'SeatRequest';

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    example: '/api/requests/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90',
  })
  href: string;

  @ApiProperty({ type: SeatRequestTripResource })
  trip: SeatRequestTripResource;

  @ApiProperty({ type: SeatRequestPassengerResource })
  passenger: SeatRequestPassengerResource;

  @ApiProperty({ enum: REQUEST_STATUSES })
  status: RequestStatus;

  @ApiProperty({
    minimum: 1,
    maximum: 4,
    example: 1,
    description: 'Seats for the passenger and their companions',
  })
  seats: number;

  @ApiProperty({ enum: ['to-campus', 'from-campus'], nullable: true })
  direction: 'to-campus' | 'from-campus' | null;

  @ApiProperty({ type: GeoPointDto, nullable: true })
  pickupLocation: GeoPointDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Calle Profesor Mulián, 29',
  })
  pickupName: string | null;

  @ApiProperty({
    type: GeoPointDto,
    nullable: true,
    description:
      'On the return from campus, where the passenger gets off; null on the way to campus and in older requests',
  })
  dropoffLocation: GeoPointDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Avenida Carlos III, 12',
  })
  dropoffName: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The stop where the passenger boards, on a trip that picks up at stops (pickupLocation and pickupName are the stop ones); null otherwise',
  })
  stopId: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Approximate pickup time estimated from the origin and pickup point',
  })
  pickupAt: string | null;

  @ApiProperty({
    description:
      'RF-24: passenger affected by the cancellation of a trip in progress',
  })
  isPriority: boolean;

  @ApiProperty({ format: 'date-time' })
  requestedAt: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the driver accepted or rejected the request',
  })
  answeredAt: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the request was cancelled',
  })
  cancelledAt: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '1234BCD',
    description:
      'Plate of the vehicle, only once the request is accepted (to recognise the car)',
  })
  vehiclePlate: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'trip_full',
    description:
      'Explanatory reason when rejected (trip_full, expired) or cancelled (no_show)',
  })
  rejectionReason: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '4821',
    description:
      '4-digit boarding code for pickup validation (visible to passenger)',
  })
  boardCode: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'My accepted seat on a delayed trip that this request replaces: it is cancelled when this one is accepted (visible to passenger)',
  })
  replacesRequestId: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the passenger boarded the vehicle',
  })
  boardedAt: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the passenger got off (the seat is completed)',
  })
  droppedOffAt: string | null;

  @ApiProperty({
    enum: DROP_OFF_ACTORS,
    nullable: true,
    description:
      'Who marked the drop-off: the driver («Ha bajado»), the passenger («He llegado») or the system when the trip finished',
  })
  droppedOffBy: DropOffActor | null;
}

export class BoardSeatRequestDto {
  @ApiProperty({
    example: '4821',
    description: 'Código de recogida de 4 cifras proporcionado por el pasajero',
  })
  @IsString()
  @Length(4, 4)
  @Matches(/^\d{4}$/, {
    message: 'El código de recogida debe tener 4 cifras numéricas',
  })
  code: string;
}

export function requestHref(id: string): string {
  return `/${API_PREFIX}/requests/${id}`;
}

export function toSeatRequestResource(
  {
    request,
    passengerName,
    passengerAvatarKey,
    passengerPreferences,
    vehiclePlate,
  }: RequestView,
  currentUserId?: string,
): SeatRequestResource {
  const isPassenger = !currentUserId || currentUserId === request.passengerId;
  return {
    '@type': 'SeatRequest',
    id: request.id,
    href: requestHref(request.id),
    trip: { id: request.tripId, href: tripHref(request.tripId) },
    passenger: {
      id: request.passengerId,
      name: passengerName,
      avatarKey: passengerAvatarKey,
      preferences: passengerPreferences,
    },
    status: request.status,
    seats: request.seats,
    direction: request.direction,
    pickupLocation: toGeoPoint(request.pickupLocation),
    pickupName: request.pickupName,
    dropoffLocation: toGeoPoint(request.dropoffLocation),
    dropoffName: request.dropoffName ?? null,
    stopId: request.stopId ?? null,
    pickupAt: isoOrNull(request.pickupAt),
    isPriority: request.isPriority,
    requestedAt: request.requestedAt.toISOString(),
    answeredAt: isoOrNull(request.answeredAt),
    cancelledAt: isoOrNull(request.cancelledAt),
    vehiclePlate,
    rejectionReason: request.rejectionReason ?? null,
    // El código para subir, solo para el pasajero
    boardCode: isPassenger ? (request.boardCode ?? null) : null,
    replacesRequestId: isPassenger ? (request.replacesRequestId ?? null) : null,
    boardedAt: isoOrNull(request.boardedAt),
    droppedOffAt: isoOrNull(request.droppedOffAt),
    droppedOffBy: request.droppedOffBy ?? null,
  };
}

function isoOrNull(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}

// Punto GeoJSON solo con la longitud y la latitud (RFC 7946)
function toGeoPoint(
  point: RequestView['request']['pickupLocation'] | undefined,
): GeoPointDto | null {
  return point
    ? {
        type: 'Point',
        coordinates: [point.coordinates[0], point.coordinates[1]],
      }
    : null;
}
