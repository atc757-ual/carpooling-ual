import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDate,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateBy,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { GeoPointDto } from '../../../shared/geo/geo-point.dto';
import { TRIP_PICKUP_MODES } from '../entities/trip.entity';
import type { TripPickupMode } from '../entities/trip.entity';
import {
  ALLOWED_MAX_DETOUR_M,
  DEFAULT_MAX_DETOUR_M,
  MAX_TRIP_STOPS,
} from '../trip-timing';
import { MAX_REPEAT_DATES } from '../trip-series';

// Una parada (recogida en puntos): un lugar público que elige el conductor
class TripStopInputDto {
  @ApiProperty({ maxLength: 160, example: 'Av. del Mediterráneo, 2' })
  @IsString()
  @Length(1, 160)
  name!: string;

  @ApiProperty({
    type: GeoPointDto,
    example: { type: 'Point', coordinates: [-2.4489, 36.8389] },
  })
  @IsDefined()
  @ValidateNested()
  @Type(() => GeoPointDto)
  location!: GeoPointDto;
}

// La vuelta que se publica con la ida: otro viaje con el origen y el destino
// al revés, el mismo vehículo y el mismo desvío
class ReturnTripDto {
  @ApiProperty({
    format: 'date-time',
    example: '2026-11-03T14:30:00Z',
    description: 'When the driver leaves for the return trip',
  })
  @Type(() => Date)
  @IsDate()
  departureAt!: Date;

  @ApiProperty({ minimum: 1, maximum: 8, example: 3 })
  @IsInt()
  @Min(1)
  @Max(8)
  offeredSeats!: number;
}

// Cuerpo de POST /api/trips (RF-04). Valida la FORMA; las reglas de negocio
// (conductor listo, vehículo suyo, plazas ≤ capacidad, salida futura) están
// en TripsService. La hora, de salida o de llegada (una de las dos)
export class PublishTripDto {
  @ApiProperty({ format: 'uuid', description: 'One of my active vehicles' })
  @IsUUID()
  vehicleId!: string;

  @ApiProperty({
    type: GeoPointDto,
    example: { type: 'Point', coordinates: [-2.4637, 36.8381] },
  })
  @IsDefined()
  @ValidateNested()
  @Type(() => GeoPointDto)
  origin!: GeoPointDto;

  @ApiProperty({
    type: GeoPointDto,
    example: { type: 'Point', coordinates: [-2.4058, 36.8297] },
  })
  @IsDefined()
  @ValidateNested()
  @Type(() => GeoPointDto)
  destination!: GeoPointDto;

  @ApiPropertyOptional({
    format: 'date-time',
    example: '2026-11-03T07:30:00Z',
    description: 'When the driver leaves. Send it or arrivalAt, not both',
  })
  @ValidateIf((dto: PublishTripDto) => dto.arrivalAt === undefined)
  @Type(() => Date)
  @IsDate()
  departureAt?: Date;

  @ApiPropertyOptional({
    format: 'date-time',
    example: '2026-11-03T08:00:00Z',
    description:
      'Latest arrival at the destination (e.g. to the campus). The departure is computed from the route and the maximum detour, so the driver arrives on time even after picking someone up. Send it or departureAt, not both',
  })
  @Type(() => Date)
  @ValidateBy({
    name: 'arrivalOrDeparture',
    validator: {
      validate: (value: unknown, args): boolean => {
        const hasDeparture =
          (args?.object as PublishTripDto).departureAt !== undefined;
        return hasDeparture
          ? value === undefined
          : value instanceof Date && !Number.isNaN(value.getTime());
      },
      defaultMessage: () => 'send either departureAt or arrivalAt',
    },
  })
  arrivalAt?: Date;

  @ApiProperty({
    minimum: 1,
    maximum: 8,
    description: 'Seats offered to passengers (at most the vehicle capacity)',
    example: 3,
  })
  @IsInt()
  @Min(1)
  @Max(8)
  offeredSeats!: number;

  @ApiPropertyOptional({
    default: false,
    description:
      'Accept the requests that fit (seats and detour) automatically; the rest wait for the driver. The return trip gets the same',
  })
  @IsOptional()
  @IsBoolean()
  autoAccept?: boolean;

  @ApiPropertyOptional({
    enum: TRIP_PICKUP_MODES,
    default: 'on_route',
    description:
      'How the driver picks up: on the route, up to maxDetourM, or at the stops (only towards the campus)',
  })
  @IsOptional()
  @IsIn(TRIP_PICKUP_MODES)
  pickupMode?: TripPickupMode;

  @ApiPropertyOptional({
    type: [TripStopInputDto],
    minItems: 1,
    maxItems: MAX_TRIP_STOPS,
    description:
      'With pickupMode stops: the stops on the way to the campus, in any order (they are ordered along the route)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_TRIP_STOPS)
  @ValidateNested({ each: true })
  @Type(() => TripStopInputDto)
  stops?: TripStopInputDto[];

  @ApiPropertyOptional({
    enum: ALLOWED_MAX_DETOUR_M,
    default: DEFAULT_MAX_DETOUR_M,
    description:
      'Metres the driver goes off the route to pick up (only on the route)',
  })
  @IsOptional()
  @IsIn(ALLOWED_MAX_DETOUR_M)
  maxDetourM?: number;

  @ApiPropertyOptional({
    type: ReturnTripDto,
    description:
      'Also publish the return trip (origin and destination swapped, same vehicle and detour, picking up on the route). Both trips are published or none: RETURN_TRIP_REJECTED says the return breaks a rule',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ReturnTripDto)
  returnTrip?: ReturnTripDto;

  @ApiPropertyOptional({
    type: [String],
    format: 'date',
    maxItems: MAX_REPEAT_DATES,
    example: ['2026-12-02', '2026-12-04'],
    description:
      'Also publish the same trip (and its return) on these other days, at the same local time in Spain: after the first day and at most a month from today. Only when the admin turned multi-day publishing on (MULTI_DAY_PUBLISHING_DISABLED). All trips are published or none: REPEAT_DATE_REJECTED says which day breaks a rule',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_REPEAT_DATES)
  @ArrayUnique()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true })
  repeatDates?: string[];

  // Obligatorio: sin él, el viaje no se puede reconocer en las listas
  @ApiProperty({
    maxLength: 160,
    description: 'Name of the origin as chosen when publishing',
    example: 'Roquetas de Mar',
  })
  @IsString()
  @Length(1, 160)
  originName!: string;

  @ApiProperty({
    maxLength: 160,
    description: 'Name of the destination as chosen when publishing',
    example: 'Campus UAL · Parking P1 (Sur)',
  })
  @IsString()
  @Length(1, 160)
  destinationName!: string;

  // Lo que se enseña del extremo, en vez de la calle, a quien no tiene plaza
  @ApiPropertyOptional({
    maxLength: 160,
    description:
      'Locality of the origin, as the address search gives it. Whoever has no seat on the trip sees it instead of the street',
    example: 'Roquetas de Mar',
  })
  @IsOptional()
  @IsString()
  @Length(1, 160)
  originLocality?: string;

  @ApiPropertyOptional({
    maxLength: 160,
    description: 'Locality of the destination, as the address search gives it',
    example: 'La Cañada de San Urbano (Almería)',
  })
  @IsOptional()
  @IsString()
  @Length(1, 160)
  destinationLocality?: string;
}
