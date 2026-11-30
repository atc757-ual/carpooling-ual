import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { AccessTokenPayload } from '../../shared/auth/access-token-payload';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { ApiErrorResponses } from '../../shared/http/api-error-responses.decorator';
import { dataExportFileName, DataExportService } from './data-export.service';
import { ConfirmDataExportDto } from './dto/confirm-data-export.dto';
import { DataExportResource } from './dto/data-export.resource';

const AUTH_ERRORS = {
  [HttpStatus.UNAUTHORIZED]: ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
};

@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me/data-export')
export class DataExportController {
  constructor(private readonly dataExport: DataExportService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Send a 6-digit email code to download my data',
    description:
      'Right of access and portability (GDPR arts. 15 and 20). Sends a 6-digit code by email to the authenticated user (purpose data_export, valid for 15 minutes, at most one code per minute and 5 requests per recipient per 15 minutes; further requests are locked for 5 minutes).',
  })
  @ApiAcceptedResponse({ description: 'Data export code queued' })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.TOO_MANY_REQUESTS]: ['OTP_SEND_RATE_LIMITED'],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
  })
  async requestCode(
    @CurrentUser() currentUser: AccessTokenPayload,
  ): Promise<void> {
    await this.dataExport.requestCode(currentUser.sub);
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Download my data with the 6-digit email code',
    description:
      'Spends the code (single use) and returns all the data of the user as a JSON file (Content-Disposition: attachment): account, profiles, vehicles, consents, trips as driver, seat requests, own chat messages, reviews given and published reviews received, reported incidents and notifications. Never the password nor personal data of other people.',
  })
  @ApiOkResponse({ type: DataExportResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: [
      'VALIDATION_FAILED',
      'INVALID_VERIFICATION_CODE',
    ],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
    [HttpStatus.TOO_MANY_REQUESTS]: [
      'TOO_MANY_ATTEMPTS',
      'OTP_SEND_RATE_LIMITED',
    ],
  })
  async confirm(
    @CurrentUser() currentUser: AccessTokenPayload,
    @Body() dto: ConfirmDataExportDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DataExportResource> {
    const now = new Date();
    const data = await this.dataExport.confirm(currentUser.sub, dto.code, now);
    response.setHeader(
      'Content-Disposition',
      'attachment; filename="' + dataExportFileName(now) + '"',
    );
    return data;
  }
}
