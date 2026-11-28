import { Controller, Get, HttpStatus } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Profiles } from '../../../shared/auth/profiles.decorator';
import { ApiErrorResponses } from '../../../shared/http/api-error-responses.decorator';
import {
  CalibrationReportResource,
  toCalibrationReportResource,
} from './calibration.resource';
import { CalibrationService } from './calibration.service';

// El informe de calibración del gemelo en el panel. Solo para administradores
@ApiTags('digital twin')
@ApiBearerAuth()
@Profiles('admin')
@Controller('admin/calibration')
export class CalibrationController {
  constructor(private readonly calibration: CalibrationService) {}

  @Get()
  @ApiOperation({
    summary: 'Get the calibration report of the digital twin',
    description:
      'What the twin predicted against what happened, for the last 30 days up to yesterday: the planned pick-up time against boarding, and whether its delay notices were right. With CALIBRATION_SYNTHETIC, days without real pick-ups get synthetic figures, marked with isSynthetic.',
  })
  @ApiOkResponse({ type: CalibrationReportResource })
  @ApiErrorResponses({
    [HttpStatus.UNAUTHORIZED]: ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
  })
  async get(): Promise<CalibrationReportResource> {
    return toCalibrationReportResource(await this.calibration.getReport());
  }
}
