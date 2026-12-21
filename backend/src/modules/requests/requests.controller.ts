import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { AccessTokenPayload } from '../../shared/auth/access-token-payload';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { Profiles } from '../../shared/auth/profiles.decorator';
import { ApiErrorResponses } from '../../shared/http/api-error-responses.decorator';
import { uuidParam } from '../../shared/http/validation';
import {
  ApiPaginatedResponse,
  setPaginationHeaders,
} from '../../shared/pagination/paginated';
import { PaginationQueryDto } from '../../shared/pagination/pagination-query.dto';
import { LateCancellationsService } from '../trips/late-cancellations.service';
import { RequestSeatsDto } from './dto/request-seats.dto';
import {
  RequestingStatusResource,
  toRequestingStatusResource,
} from './dto/requesting-status.resource';
import {
  BoardSeatRequestDto,
  SeatRequestResource,
  toSeatRequestResource,
} from './dto/seat-request.resource';
import { RequestAction } from './request-action.decorator';
import { RequestsService } from './requests.service';
import { RequestDropOffService } from './request-drop-off.service';

const AUTH_ERRORS = {
  [HttpStatus.UNAUTHORIZED]: ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
};

// Solicitudes de plaza (RF-08 a RF-10). El pasajero solicita y cancela; el
// conductor del viaje acepta o rechaza. Solo ellos dos ven cada solicitud
@ApiTags('seat requests')
@ApiBearerAuth()
@Controller()
export class RequestsController {
  constructor(
    private readonly requestsService: RequestsService,
    private readonly lateCancellations: LateCancellationsService,
    private readonly dropOffs: RequestDropOffService,
  ) {}

  // --- Pasajero

  @Post('trips/:tripId/requests')
  @Profiles('passenger')
  @ApiOperation({
    summary: 'Request a seat in a trip',
    description:
      'RF-08. For the passenger and, if the platform allows it, their companions (1 seat by default; at most maxSeatsPerRequest of GET /api/settings, 1 since 03/12/2026, never more than 4). A passenger may have at most three pending requests whose trip schedules overlap. The trip must be published or confirmed, not yet departed, with enough seats left and not your own.',
  })
  @ApiParam({ name: 'tripId', format: 'uuid' })
  @ApiCreatedResponse({
    type: SeatRequestResource,
    headers: { Location: { description: 'Link to the new seat request' } },
  })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: [
      'VALIDATION_FAILED',
      'INVALID_REQUEST_PICKUP',
      'STOP_REQUIRED',
      'STOP_NOT_IN_TRIP',
      'SEATS_ABOVE_LIMIT',
    ],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
    [HttpStatus.NOT_FOUND]: ['TRIP_NOT_FOUND'],
    [HttpStatus.CONFLICT]: [
      'TRIP_NOT_OPEN',
      'TRIP_FULL',
      'CANNOT_REQUEST_OWN_TRIP',
      'REQUEST_OVERLAPS_OWN_TRIP',
      'REQUEST_ALREADY_EXISTS',
      'TOO_MANY_PENDING_REQUESTS',
      'REQUESTING_SUSPENDED',
      'TRIP_CHANGED_RETRY',
      'REQUEST_NOT_REPLACEABLE',
    ],
  })
  async request(
    @CurrentUser() passenger: AccessTokenPayload,
    @Param('tripId', uuidParam('tripId')) tripId: string,
    @Body() body: RequestSeatsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SeatRequestResource> {
    const request = toSeatRequestResource(
      await this.requestsService.request(passenger.sub, tripId, {
        seats: body.seats,
        replacesRequestId: body.replacesRequestId,
        pickupContext: body.direction
          ? {
              direction: body.direction,
              pickupLocation: body.pickupLocation,
              pickupName: body.pickupName,
              stopId: body.stopId,
              dropoffLocation: body.dropoffLocation,
              dropoffName: body.dropoffName,
            }
          : undefined,
      }),
      passenger.sub,
    );
    response.setHeader('Location', request.href);
    return request;
  }

  @Get('users/me/requests')
  @Profiles('passenger')
  @ApiOperation({ summary: 'List my seat requests, the newest first' })
  @ApiPaginatedResponse(SeatRequestResource)
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: [
      'VALIDATION_FAILED',
      'INVALID_REQUEST_PICKUP',
      'STOP_REQUIRED',
      'STOP_NOT_IN_TRIP',
    ],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
  })
  async listMine(
    @CurrentUser() passenger: AccessTokenPayload,
    @Query() pagination: PaginationQueryDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SeatRequestResource[]> {
    const page = await this.requestsService.listForPassenger(
      passenger.sub,
      pagination,
    );
    setPaginationHeaders(response, page);
    return page.items.map((item) => toSeatRequestResource(item, passenger.sub));
  }

  // Cancelaciones tardías del pasajero y si puede pedir plaza (el detalle del
  // viaje avisa antes de solicitar)
  @Get('users/me/requesting-status')
  @Profiles('passenger')
  @ApiOperation({
    summary: 'Get my requesting status',
    description:
      'Late cancellations in the last 30 days and, after 3, until when requesting seats is suspended (7 days from the last one).',
  })
  @ApiOkResponse({ type: RequestingStatusResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
  })
  async getRequestingStatus(
    @CurrentUser() passenger: AccessTokenPayload,
  ): Promise<RequestingStatusResource> {
    return toRequestingStatusResource(
      await this.lateCancellations.getRequestingStatus(passenger.sub),
    );
  }

  @RequestAction({
    action: 'cancel',
    profile: 'passenger',
    summary: 'Cancel my seat request',
    description:
      'Before the trip starts. An accepted request gives its seat back (RF-10). Once started, it requires an incident (RF-23).',
    notAllowedCode: 'NOT_REQUEST_PASSENGER',
    conflictCodes: ['TRIP_ALREADY_STARTED', 'INVALID_REQUEST_TRANSITION'],
  })
  async cancel(
    @CurrentUser() passenger: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.requestsService.cancel(passenger.sub, id),
      passenger.sub,
    );
  }

  // --- Conductor

  @Get('trips/:tripId/requests')
  @Profiles('driver')
  @ApiOperation({
    summary: 'List the seat requests of my trip',
    description: 'Priority requests first (RF-24), then by arrival.',
  })
  @ApiParam({ name: 'tripId', format: 'uuid' })
  @ApiPaginatedResponse(SeatRequestResource)
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED', 'NOT_TRIP_DRIVER'],
    [HttpStatus.NOT_FOUND]: ['TRIP_NOT_FOUND'],
  })
  async listForTrip(
    @CurrentUser() driver: AccessTokenPayload,
    @Param('tripId', uuidParam('tripId')) tripId: string,
    @Query() pagination: PaginationQueryDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SeatRequestResource[]> {
    const page = await this.requestsService.listForTrip(
      driver.sub,
      tripId,
      pagination,
    );
    setPaginationHeaders(response, page);
    return page.items.map((item) => toSeatRequestResource(item, driver.sub));
  }

  @RequestAction({
    action: 'accept',
    profile: 'driver',
    summary: 'Accept a seat request',
    description:
      'RF-09/RF-10. Takes a seat; the first acceptance confirms the trip.',
    notAllowedCode: 'NOT_TRIP_DRIVER',
    conflictCodes: [
      'TRIP_FULL',
      'TRIP_NOT_OPEN',
      'INVALID_REQUEST_TRANSITION',
      'PASSENGER_DRIVES_THEN',
    ],
  })
  async accept(
    @CurrentUser() driver: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.requestsService.accept(driver.sub, id),
      driver.sub,
    );
  }

  @RequestAction({
    action: 'reject',
    profile: 'driver',
    summary: 'Reject a seat request (RF-09)',
    notAllowedCode: 'NOT_TRIP_DRIVER',
    conflictCodes: ['INVALID_REQUEST_TRANSITION'],
  })
  async reject(
    @CurrentUser() driver: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.requestsService.reject(driver.sub, id),
      driver.sub,
    );
  }

  @RequestAction({
    action: 'board',
    profile: 'driver',
    summary: 'Validate passenger boarding with 4-digit code',
    description:
      'Driver validates that the passenger boarded the vehicle using their 4-digit numeric code.',
    notAllowedCode: 'NOT_TRIP_DRIVER',
    invalidCodes: ['INVALID_BOARD_CODE'],
    conflictCodes: ['ALREADY_BOARDED', 'INVALID_REQUEST_TRANSITION'],
  })
  async board(
    @CurrentUser() driver: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
    @Body() body: BoardSeatRequestDto,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.requestsService.board(driver.sub, id, body.code),
      driver.sub,
    );
  }

  @RequestAction({
    action: 'no-show',
    profile: 'driver',
    summary: 'Mark passenger as no-show after waiting 5 minutes',
    description:
      'Driver marks that the passenger did not show up after waiting at least 5 minutes. Cancels the request and records a late cancellation for the passenger.',
    notAllowedCode: 'NOT_TRIP_DRIVER',
    invalidCodes: ['PICKUP_GRACE_PERIOD_ACTIVE'],
    conflictCodes: ['INVALID_REQUEST_TRANSITION'],
  })
  async noShow(
    @CurrentUser() driver: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.requestsService.noShow(driver.sub, id),
      driver.sub,
    );
  }

  @RequestAction({
    action: 'drop-off',
    profile: 'driver',
    summary: 'Mark that the passenger got off («Ha bajado»)',
    description:
      'During the trip, with the passenger on board. Closes the seat (completed); marking it again returns the same seat. When no accepted passenger is left on board, the trip finishes.',
    notAllowedCode: 'NOT_TRIP_DRIVER',
    conflictCodes: [
      'TRIP_NOT_IN_PROGRESS',
      'PASSENGER_NOT_BOARDED',
      'INVALID_REQUEST_TRANSITION',
    ],
  })
  async dropOff(
    @CurrentUser() driver: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.dropOffs.dropOff(driver.sub, id),
      driver.sub,
    );
  }

  @RequestAction({
    action: 'arrive',
    profile: 'passenger',
    summary: 'Mark that I have arrived («He llegado»)',
    description:
      'During the trip, once on board. Closes my seat (completed) and lets me review the driver; marking it again returns the same seat. When no accepted passenger is left on board, the trip finishes.',
    notAllowedCode: 'NOT_REQUEST_PASSENGER',
    conflictCodes: [
      'TRIP_NOT_IN_PROGRESS',
      'PASSENGER_NOT_BOARDED',
      'INVALID_REQUEST_TRANSITION',
    ],
  })
  async arrive(
    @CurrentUser() passenger: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.dropOffs.arrive(passenger.sub, id),
      passenger.sub,
    );
  }

  // --- Pasajero o conductor

  @Get('requests/:id')
  @ApiOperation({
    summary: 'Get a seat request',
    description: 'Only its passenger and the driver of the trip can see it.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: SeatRequestResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.NOT_FOUND]: ['REQUEST_NOT_FOUND'],
  })
  async getOne(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.requestsService.get(user.sub, id),
      user.sub,
    );
  }
}
