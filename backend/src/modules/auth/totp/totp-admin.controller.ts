import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { AccessTokenPayload } from '../../../shared/auth/access-token-payload';
import { CurrentUser } from '../../../shared/auth/current-user.decorator';
import { Profiles } from '../../../shared/auth/profiles.decorator';
import { ApiErrorResponses } from '../../../shared/http/api-error-responses.decorator';
import { uuidParam } from '../../../shared/http/validation';
import { ResetTotpDto } from './dto/totp.dto';
import { TotpResetService } from './totp-reset.service';

// El doble factor de otro administrador, desde el panel (RF-25). Aparte de
// TotpController, que es el de mi cuenta
@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class TotpAdminController {
  constructor(private readonly totpReset: TotpResetService) {}

  @Post(':id/totp/reset')
  @Profiles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Reset the two-factor authentication of another administrator',
    description:
      'RF-25. Only the principal administrator can do it, for someone who has lost the phone and the recovery codes. It removes the key and the recovery codes, closes all the sessions of that administrator and tells them by email. Their profiles do not change: they sign in with the password and set it up again with an email code.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Two-factor authentication reset' })
  @ApiErrorResponses({
    [HttpStatus.UNAUTHORIZED]: ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED', 'PRINCIPAL_ADMIN_REQUIRED'],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
    [HttpStatus.CONFLICT]: ['CANNOT_RESET_OWN_TOTP', 'TOTP_NOT_ENABLED'],
  })
  async reset(
    @CurrentUser() admin: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
    @Body() { reason }: ResetTotpDto,
  ): Promise<void> {
    await this.totpReset.reset(admin.sub, { userId: id, reason });
  }
}
