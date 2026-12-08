import { ApiProperty } from '@nestjs/swagger';
import type { Point } from 'typeorm';
import { API_PREFIX } from '../../../app.setup';
import { GeoPointDto } from '../../../shared/geo/geo-point.dto';
import { TravelPreferencesResource } from '../../users/dto/travel-preferences.resource';
import type { VehicleRecognitionDetails } from '../../users/vehicles.service';
import { TripView } from '../trips.service';
import { TRIP_FINISHERS, TRIP_STATUSES } from '../trip-status';
import type { TripFinisher, TripStatus } from '../trip-status';
import { TRIP_PICKUP_MODES } from '../entities/trip.entity';
import type { TripPickupMode } from '../entities/trip.entity';
import { ALLOWED_MAX_DETOUR_M } from '../trip-timing';

export class TripDriverResource {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Lucía', description: 'Given name only' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: 'sun' })
  avatarKey: string | null;

  @ApiProperty({ type: TravelPreferencesResource })
  preferences: TravelPreferencesResource;

  @ApiProperty({ example: 12, description: 'Number of completed trips' })
  tripCount: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: 5,
    description:
      'Average rating, available after at least three published reviews',
  })
  rating: number | null;
}

export class TripVehicleResource {
  @ApiProperty({ type: String, nullable: true, example: 'Seat' })
  brand: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Ibiza' })
  model: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'blue',
    description: 'Key of the vehicle color catalog',
  })
  color: VehicleRecognitionDetails['color'];
}

// Una parada del viaje (recogida en puntos)
class TripStopResource {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 0, description: 'Order along the route, from 0' })
  position: number;

  @ApiProperty({ example: 'Av. del Mediterráneo, 2' })
  name: string;

  @ApiProperty({ type: GeoPointDto })
  location: Point;

  @ApiProperty({
    format: 'date-time',
    description:
      'When the driver gets there, after the earlier stops where someone boards',
  })
  estimatedAt: string;
}

// Recurso TMF630 Trip. Del conductor solo se muestra el nombre, no la
// matrícula del vehículo (minimización: la verán los pasajeros aceptados)
export class TripResource {
  @ApiProperty({ enum: ['Trip'] })
  '@type': 'Trip';

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '/api/trips/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90' })
  href: string;

  @ApiProperty({
    example: 'VJ-0042',
    description: 'Short code to cite the trip (consecutive number)',
  })
  code: string;

  @ApiProperty({ type: TripDriverResource })
  driver: TripDriverResource;

  @ApiProperty({ format: 'uuid' })
  vehicleId: string;

  @ApiProperty({ type: TripVehicleResource, nullable: true })
  vehicle: VehicleRecognitionDetails | null;

  @ApiProperty({ type: GeoPointDto })
  origin: Point;

  @ApiProperty({ type: GeoPointDto })
  destination: Point;

  @ApiProperty({ format: 'date-time' })
  departureAt: string;

  @ApiProperty({ example: 3 })
  offeredSeats: number;

  @ApiProperty({ example: 3 })
  availableSeats: number;

  @ApiProperty({
    example: 10,
    description:
      'Detour budget of the whole trip, in minutes: the detours and stops (2 min each) of every accepted passenger fit in it',
  })
  maxDetourMin: number;

  @ApiProperty({
    description:
      'Whether the requests that fit (seats and detour) are accepted automatically',
    example: false,
  })
  autoAccept: boolean;

  @ApiProperty({
    enum: TRIP_PICKUP_MODES,
    description:
      'How the driver picks up: on_route (goes up to maxDetourM off the route to the passenger point) or stops (at the stops on the route)',
  })
  pickupMode: TripPickupMode;

  @ApiProperty({
    type: Number,
    nullable: true,
    enum: ALLOWED_MAX_DETOUR_M,
    description:
      'Metres the driver goes off the route to pick up (on_route); null with stops',
  })
  maxDetourM: number | null;

  @ApiProperty({
    type: [TripStopResource],
    description:
      'The stops, in order along the route (pickupMode stops); empty on the route. Public places: always exact',
  })
  stops: TripStopResource[];

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Roquetas de Mar',
    description:
      'Name of the origin as chosen when publishing; its locality, or null, when isLocationApproximate',
  })
  originName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Campus UAL · Parking P1 (Sur)',
    description:
      'Name of the destination as chosen when publishing; its locality, or null, when isLocationApproximate',
  })
  destinationName: string | null;

  @ApiProperty({ enum: TRIP_STATUSES })
  status: TripStatus;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    description: 'When the trip started; null until then',
  })
  startedAt: string | null;

  @ApiProperty({
    enum: TRIP_FINISHERS,
    nullable: true,
    description:
      'How the trip finished: the driver, the passengers (the last one got off or left) or the system (closed automatically 1 h after the estimated arrival); null until it finishes',
  })
  finishedBy: TripFinisher | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    description:
      'When the trip finished (a report after the trip is accepted until 7 days later); null until it finishes',
  })
  finishedAt: string | null;

  @ApiProperty({
    description:
      'True when origin and destination are rounded to about 500 m (campus parkings excepted): whoever is not the driver, an accepted passenger or an administrator does not see the exact points',
  })
  isLocationApproximate: boolean;
}

// El enlace a la vuelta publicada con la ida
class TripLinkResource {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '/api/trips/2f1c…' })
  href: string;
}

// Otro día de la serie publicada a la vez: su viaje y, si la hay, su vuelta
class RepeatedTripResource {
  @ApiProperty({ format: 'date', example: '2026-12-02' })
  date: string;

  @ApiProperty({ type: TripLinkResource })
  trip: TripLinkResource;

  @ApiProperty({ type: TripLinkResource, nullable: true })
  returnTrip: TripLinkResource | null;
}

// La respuesta al publicar: el viaje y, si se publicaron a la vez, la vuelta
// y los otros días
export class PublishedTripResource extends TripResource {
  @ApiProperty({
    type: TripLinkResource,
    nullable: true,
    description: 'The return trip published with it, or null',
  })
  returnTrip: TripLinkResource | null;

  @ApiProperty({
    type: [RepeatedTripResource],
    description:
      'The same trip on the other days published with it (repeatDates), in order; empty if none',
  })
  repeatedTrips: RepeatedTripResource[];
}

function tripLink(id: string | null): TripLinkResource | null {
  return id ? { id, href: tripHref(id) } : null;
}

export function toPublishedTripResource(view: TripView): PublishedTripResource {
  return {
    ...toTripResource(view),
    returnTrip: tripLink(view.returnTripId ?? null),
    repeatedTrips: (view.repeatedTrips ?? []).map((repeated) => ({
      date: repeated.date,
      trip: { id: repeated.tripId, href: tripHref(repeated.tripId) },
      returnTrip: tripLink(repeated.returnTripId),
    })),
  };
}

export function tripHref(id: string): string {
  return `/${API_PREFIX}/trips/${id}`;
}

// El número de un código de viaje («VJ-0042», «vj42»…); null si no lo es
export function parseTripCode(text: string): number | null {
  const match = /^VJ-?(\d{1,9})$/i.exec(text.trim());
  return match ? Number(match[1]) : null;
}

// «VJ-0042»: el número con al menos cuatro cifras
export function tripCode(number: number): string {
  return `VJ-${String(number).padStart(4, '0')}`;
}

export function toTripResource({
  trip,
  driverName,
  driverAvatarKey,
  driverPreferences,
  driverTripCount,
  driverRating,
  vehicle,
  isLocationApproximate = false,
  stops,
}: TripView): TripResource {
  return {
    '@type': 'Trip',
    id: trip.id,
    href: tripHref(trip.id),
    code: tripCode(trip.number),
    driver: {
      id: trip.driverId,
      name: driverName,
      avatarKey: driverAvatarKey,
      preferences: driverPreferences,
      tripCount: driverTripCount,
      rating: driverRating,
    },
    vehicleId: trip.vehicleId,
    vehicle,
    origin: trip.origin,
    destination: trip.destination,
    departureAt: trip.departureAt.toISOString(),
    offeredSeats: trip.offeredSeats,
    availableSeats: trip.availableSeats,
    maxDetourMin: trip.maxDetourMin,
    autoAccept: trip.autoAccept,
    pickupMode: trip.pickupMode,
    maxDetourM: trip.maxDetourM,
    stops: stops.map(({ id, position, name, location, estimatedAt }) => ({
      id,
      position,
      name,
      location,
      estimatedAt: estimatedAt.toISOString(),
    })),
    originName: trip.originName,
    destinationName: trip.destinationName,
    status: trip.status,
    startedAt: trip.startedAt?.toISOString() ?? null,
    finishedBy: trip.finishedBy ?? null,
    finishedAt: trip.finishedAt?.toISOString() ?? null,
    isLocationApproximate,
  };
}
