import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { AccessTokenPayload } from '../../shared/auth/access-token-payload';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { Profiles } from '../../shared/auth/profiles.decorator';
import { ApiErrorResponses } from '../../shared/http/api-error-responses.decorator';
import { uuidParam } from '../../shared/http/validation';
import { DriverDelayService } from './driver-delay.service';
import {
  DriverDelayResource,
  toDriverDelayResource,
} from './dto/driver-delay.resource';
import {
  SeatRequestResource,
  toSeatRequestResource,
} from './dto/seat-request.resource';
import { RequestAction } from './request-action.decorator';

// Soltar la plaza cuando el gemelo avisa de que el conductor llega tarde
// (ciclo de vuelta, PR B2)
@ApiTags('seat requests')
@ApiBearerAuth()
@Controller()
export class DriverDelayController {
  constructor(private readonly driverDelay: DriverDelayService) {}

  @Get('requests/:id/driver-delay')
  @Profiles('passenger')
  @ApiOperation({
    summary: 'Whether I can leave the trip because my driver is late',
    description:
      'True when the digital twin warned me (trip_delayed notice) that the driver will be late for my pick-up, the trip is in progress and I have not boarded yet.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: DriverDelayResource })
  @ApiErrorResponses({
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.UNAUTHORIZED]: ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED', 'NOT_REQUEST_PASSENGER'],
    [HttpStatus.NOT_FOUND]: ['REQUEST_NOT_FOUND'],
  })
  async getDriverDelay(
    @CurrentUser() passenger: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<DriverDelayResource> {
    return toDriverDelayResource(
      await this.driverDelay.canLeave(passenger.sub, id),
    );
  }

  @RequestAction({
    action: 'leave-delayed',
    profile: 'passenger',
    summary: 'Leave the trip because my driver is late',
    description:
      'Only after the digital twin warned that the driver will be late for my pick-up, with the trip in progress and before boarding. The seat is given back without a late-cancellation penalty, the request is cancelled with the reason driver_delayed and the relocation options become available for 30 minutes. The driver gets the passenger_left notice.',
    notAllowedCode: 'NOT_REQUEST_PASSENGER',
    conflictCodes: [
      'TRIP_NOT_IN_PROGRESS',
      'INVALID_REQUEST_TRANSITION',
      'ALREADY_BOARDED',
      'DRIVER_NOT_DELAYED',
    ],
  })
  async leave(
    @CurrentUser() passenger: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
  ): Promise<SeatRequestResource> {
    return toSeatRequestResource(
      await this.driverDelay.leave(passenger.sub, id),
      passenger.sub,
    );
  }
}
