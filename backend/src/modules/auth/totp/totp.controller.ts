import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AccessTokenPayload } from '../../../shared/auth/access-token-payload';
import { CurrentUser } from '../../../shared/auth/current-user.decorator';
import { ApiErrorResponses } from '../../../shared/http/api-error-responses.decorator';
import {
  ConfirmTotpDto,
  RequestTotpEmailCodeDto,
  StartTotpDto,
  TotpProofDto,
} from './dto/totp.dto';
import {
  TotpEnrollmentResource,
  TotpRecoveryCodesResource,
  TotpStatusResource,
  toTotpEnrollmentResource,
  toTotpStatusResource,
} from './dto/totp.resources';
import { TotpAccountService } from './totp-account.service';
import { TotpSetupService } from './totp-setup.service';

const TOKEN_ERRORS = ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'];
const FORBIDDEN = { [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'] };
const CODE_ERRORS = {
  ...FORBIDDEN,
  [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED', 'INVALID_TOTP_CODE'],
  [HttpStatus.UNAUTHORIZED]: TOKEN_ERRORS,
  [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
  [HttpStatus.TOO_MANY_REQUESTS]: ['TOO_MANY_LOGIN_ATTEMPTS'],
};

// Doble factor de mi cuenta. Solo para administradores, sin @Profiles('admin'):
// hasta activarlo, su token no lleva ese perfil (lo comprueba el service)
@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me/totp')
export class TotpController {
  constructor(
    private readonly totpAccount: TotpAccountService,
    private readonly totpSetup: TotpSetupService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get my two-factor authentication status' })
  @ApiOkResponse({ type: TotpStatusResource })
  @ApiErrorResponses({
    ...FORBIDDEN,
    [HttpStatus.UNAUTHORIZED]: TOKEN_ERRORS,
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
  })
  async getStatus(
    @CurrentUser() { sub }: AccessTokenPayload,
  ): Promise<TotpStatusResource> {
    return toTotpStatusResource(await this.totpAccount.getStatus(sub));
  }

  @Post('email-code')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Send a 6-digit email code to set up two-factor authentication',
    description:
      'It needs the password, unless the access token comes straight from ' +
      'the login. The code is valid for 15 minutes; at most one per minute ' +
      'and 5 requests per recipient per 15 minutes.',
  })
  @ApiAcceptedResponse({ description: 'Setup code queued' })
  @ApiErrorResponses({
    [HttpStatus.FORBIDDEN]: [
      'PROFILE_REQUIRED',
      'PASSWORD_CONFIRMATION_REQUIRED',
    ],
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.UNAUTHORIZED]: ['INVALID_CREDENTIALS', ...TOKEN_ERRORS],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
    [HttpStatus.CONFLICT]: ['TOTP_ALREADY_ENABLED'],
    [HttpStatus.TOO_MANY_REQUESTS]: [
      'TOO_MANY_LOGIN_ATTEMPTS',
      'OTP_SEND_RATE_LIMITED',
    ],
  })
  async requestEmailCode(
    @CurrentUser() { sub, isPasswordRecent }: AccessTokenPayload,
    @Body() { password }: RequestTotpEmailCodeDto,
  ): Promise<void> {
    await this.totpSetup.requestCode(sub, {
      password,
      isPasswordRecent: isPasswordRecent === true,
    });
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start setting up two-factor authentication',
    description:
      'Returns a new key for the authenticator app, with the code sent by ' +
      'email. Nothing changes at login until it is confirmed with a code of ' +
      'the app.',
  })
  @ApiOkResponse({ type: TotpEnrollmentResource })
  @ApiErrorResponses({
    ...FORBIDDEN,
    [HttpStatus.BAD_REQUEST]: [
      'VALIDATION_FAILED',
      'INVALID_VERIFICATION_CODE',
    ],
    [HttpStatus.UNAUTHORIZED]: TOKEN_ERRORS,
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
    [HttpStatus.CONFLICT]: ['TOTP_ALREADY_ENABLED'],
    [HttpStatus.TOO_MANY_REQUESTS]: [
      'TOO_MANY_ATTEMPTS',
      'OTP_SEND_RATE_LIMITED',
    ],
  })
  async start(
    @CurrentUser() { sub }: AccessTokenPayload,
    @Body() { emailCode }: StartTotpDto,
  ): Promise<TotpEnrollmentResource> {
    return toTotpEnrollmentResource(await this.totpSetup.start(sub, emailCode));
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Enable two-factor authentication with the first code',
    description:
      'Returns the recovery codes, only once, and closes my other sessions.',
  })
  @ApiOkResponse({ type: TotpRecoveryCodesResource })
  @ApiErrorResponses({
    ...CODE_ERRORS,
    [HttpStatus.CONFLICT]: ['TOTP_NOT_ENABLED', 'TOTP_ALREADY_ENABLED'],
  })
  async confirm(
    @CurrentUser() { sub }: AccessTokenPayload,
    @Body() { code, refreshToken }: ConfirmTotpDto,
  ): Promise<TotpRecoveryCodesResource> {
    return {
      '@type': 'TotpRecoveryCodes',
      recoveryCodes: await this.totpAccount.confirm(sub, {
        code,
        refreshToken,
      }),
    };
  }

  @Post('disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Disable two-factor authentication',
    description: 'With a code of the app or a recovery code.',
  })
  @ApiNoContentResponse({ description: 'Two-factor authentication disabled' })
  @ApiErrorResponses({
    ...CODE_ERRORS,
    [HttpStatus.CONFLICT]: ['TOTP_NOT_ENABLED'],
  })
  async disable(
    @CurrentUser() { sub }: AccessTokenPayload,
    @Body() { code, recoveryCode }: TotpProofDto,
  ): Promise<void> {
    await this.totpAccount.disable(sub, { code, recoveryCode });
  }
}
