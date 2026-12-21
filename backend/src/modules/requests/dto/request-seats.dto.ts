import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { GeoPointDto } from '../../../shared/geo/geo-point.dto';

const MAX_REQUESTED_SEATS = 4;
const REQUEST_DIRECTIONS = ['to-campus', 'from-campus'] as const;

// La bajada es opcional (clientes anteriores), pero si llega uno de sus dos
// campos en la vuelta, hacen falta los dos
function hasDropoff(request: RequestSeatsDto): boolean {
  return (
    request.direction === 'from-campus' &&
    (request.dropoffLocation !== undefined || request.dropoffName !== undefined)
  );
}

// Cuerpo (opcional) de POST /api/trips/{tripId}/requests: cuántas plazas
// pide el pasajero (él y sus compañeros)
export class RequestSeatsDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_REQUESTED_SEATS,
    default: 1,
    description: 'Seats for the passenger and their companions',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_REQUESTED_SEATS)
  seats?: number;

  @ApiPropertyOptional({
    enum: REQUEST_DIRECTIONS,
    description: 'Passenger direction chosen in search',
  })
  @IsOptional()
  @IsIn(REQUEST_DIRECTIONS)
  direction?: (typeof REQUEST_DIRECTIONS)[number];

  @ApiPropertyOptional({
    type: GeoPointDto,
    description:
      'Passenger pickup point for a trip to campus (unless it picks up at stops: stopId); ignored for the return trip',
    example: { type: 'Point', coordinates: [-2.6, 36.76] },
  })
  @ValidateIf(
    (request: RequestSeatsDto) =>
      request.direction === 'to-campus' && request.stopId === undefined,
  )
  @IsDefined()
  @ValidateNested()
  @Type(() => GeoPointDto)
  pickupLocation?: GeoPointDto;

  @ApiPropertyOptional({
    maxLength: 160,
    description: 'Label of the passenger pickup point',
    example: 'Calle Profesor Mulián, 29',
  })
  @ValidateIf(
    (request: RequestSeatsDto) =>
      request.direction === 'to-campus' && request.stopId === undefined,
  )
  @IsDefined()
  @IsString()
  @MaxLength(160)
  pickupName?: string;

  @ApiPropertyOptional({
    type: GeoPointDto,
    description:
      'On the return from campus, where the passenger gets off (the address searched); sent with dropoffName and ignored on the way to campus',
    example: { type: 'Point', coordinates: [-2.6, 36.76] },
  })
  @ValidateIf(hasDropoff)
  @IsDefined()
  @ValidateNested()
  @Type(() => GeoPointDto)
  dropoffLocation?: GeoPointDto;

  @ApiPropertyOptional({
    maxLength: 160,
    description: 'Label of the place where the passenger gets off',
    example: 'Avenida Carlos III, 12',
  })
  @ValidateIf(hasDropoff)
  @IsDefined()
  @IsString()
  @MaxLength(160)
  dropoffName?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Towards the campus, on a trip that picks up at stops: the chosen stop (then pickupLocation and pickupName are not sent)',
  })
  @IsOptional()
  @IsUUID()
  stopId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'My accepted seat on a trip whose driver is late that this request replaces: I keep it until this one is accepted, and then it is cancelled without penalty',
  })
  @IsOptional()
  @IsUUID()
  replacesRequestId?: string;
}
