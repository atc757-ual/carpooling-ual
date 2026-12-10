import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Profiles } from '../../shared/auth/profiles.decorator';
import { ApiErrorResponses } from '../../shared/http/api-error-responses.decorator';
import { dateParam } from '../../shared/http/validation';
import {
  ApiPaginatedResponse,
  setPaginationHeaders,
} from '../../shared/pagination/paginated';
import { PaginationQueryDto } from '../../shared/pagination/pagination-query.dto';
import { DailySimulationService } from './daily/daily-simulation.service';
import {
  DailySimulationDayResource,
  toDailySimulationDayResource,
} from './dto/daily-simulation-day.resource';
import {
  DailySimulationTripResource,
  toDailySimulationTripResource,
} from './dto/daily-simulation-trip.resource';

const ADMIN_ERRORS = {
  [HttpStatus.UNAUTHORIZED]: ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
  [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
};
const LIST_ERRORS = {
  ...ADMIN_ERRORS,
  [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
};
const DAY_ERRORS = {
  ...LIST_ERRORS,
  [HttpStatus.NOT_FOUND]: ['DAILY_SIMULATION_DAY_NOT_FOUND'],
};
const SYNTHETIC =
  'Synthetic activity of the daily simulation, not real usage data.';

// Historial de la simulación diaria para el panel. Solo administradores
@ApiTags('daily-simulation')
@ApiBearerAuth()
@Profiles('admin')
@Controller('admin/daily-simulation')
export class DailySimulationController {
  constructor(private readonly dailySimulation: DailySimulationService) {}

  @Get('days')
  @ApiOperation({
    summary: 'List the simulated days',
    description: `${SYNTHETIC} The most recent first, with their summary.`,
  })
  @ApiPaginatedResponse(DailySimulationDayResource)
  @ApiErrorResponses(LIST_ERRORS)
  async listDays(
    @Query() query: PaginationQueryDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DailySimulationDayResource[]> {
    const page = await this.dailySimulation.listDays(query);
    setPaginationHeaders(response, page);
    return page.items.map(toDailySimulationDayResource);
  }

  @Get('days/:date')
  @ApiOperation({
    summary: 'Get a simulated day',
    description: `${SYNTHETIC} Its profile (sources and assumptions), the real settings and the weather used, and its summary.`,
  })
  @ApiParam({ name: 'date', format: 'date', example: '2026-12-09' })
  @ApiOkResponse({ type: DailySimulationDayResource })
  @ApiErrorResponses(DAY_ERRORS)
  async getDay(
    @Param('date', dateParam('date')) date: string,
  ): Promise<DailySimulationDayResource> {
    return toDailySimulationDayResource(
      await this.dailySimulation.getDay(date),
    );
  }

  @Get('days/:date/trips')
  @ApiOperation({
    summary: 'List the trips of a simulated day',
    description: `${SYNTHETIC} By planned departure; drivers and passengers are synthetic agents.`,
  })
  @ApiParam({ name: 'date', format: 'date', example: '2026-12-09' })
  @ApiPaginatedResponse(DailySimulationTripResource)
  @ApiErrorResponses(DAY_ERRORS)
  async listTrips(
    @Param('date', dateParam('date')) date: string,
    @Query() query: PaginationQueryDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DailySimulationTripResource[]> {
    const page = await this.dailySimulation.listTrips(date, query);
    setPaginationHeaders(response, page);
    return page.items.map(toDailySimulationTripResource);
  }

  @Delete('days')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Clear the synthetic history',
    description:
      'Deletes every simulated day and its trips. With the switch on, the missing days are simulated again.',
  })
  @ApiNoContentResponse()
  @ApiErrorResponses(ADMIN_ERRORS)
  async clearHistory(): Promise<void> {
    await this.dailySimulation.clearHistory();
  }
}
