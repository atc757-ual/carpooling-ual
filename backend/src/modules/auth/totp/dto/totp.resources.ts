import { ApiProperty } from '@nestjs/swagger';
import { TotpChallenge } from '../totp-login.service';
import { TotpStatus } from '../totp.service';
import { TotpEnrollment } from '../totp-setup.service';

// Recursos TMF630 del doble factor. Clases para que OpenAPI pueda describirlas
export class TotpStatusResource {
  @ApiProperty({ enum: ['TotpStatus'] })
  '@type': 'TotpStatus';

  @ApiProperty()
  isEnabled: boolean;

  @ApiProperty({
    description: 'Administrators cannot use the admin panel without it',
  })
  isRequired: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  enabledAt: string | null;

  @ApiProperty({ example: 8 })
  recoveryCodesLeft: number;
}

export class TotpEnrollmentResource {
  @ApiProperty({ enum: ['TotpEnrollment'] })
  '@type': 'TotpEnrollment';

  @ApiProperty({ description: 'Base32 key, to type it in the app' })
  secret: string;

  @ApiProperty({ description: 'otpauth:// URI, to show it as a QR code' })
  otpauthUri: string;
}

export class TotpRecoveryCodesResource {
  @ApiProperty({ enum: ['TotpRecoveryCodes'] })
  '@type': 'TotpRecoveryCodes';

  @ApiProperty({
    type: [String],
    description: 'Only returned here: they cannot be read again',
    example: ['ABCDE-FGHIJ'],
  })
  recoveryCodes: string[];
}

export class TotpChallengeResource {
  @ApiProperty({ enum: ['TotpChallenge'] })
  '@type': 'TotpChallenge';

  @ApiProperty({
    description: 'Send it to /api/auth/login/totp. It is not an access token',
  })
  challengeToken: string;

  @ApiProperty({ description: 'Lifetime in seconds', example: 300 })
  expiresIn: number;
}

export function toTotpStatusResource(status: TotpStatus): TotpStatusResource {
  return {
    '@type': 'TotpStatus',
    isEnabled: status.isEnabled,
    isRequired: status.isRequired,
    enabledAt: status.enabledAt?.toISOString() ?? null,
    recoveryCodesLeft: status.recoveryCodesLeft,
  };
}

export function toTotpEnrollmentResource(
  enrollment: TotpEnrollment,
): TotpEnrollmentResource {
  return { '@type': 'TotpEnrollment', ...enrollment };
}

export function toTotpChallengeResource(
  challenge: TotpChallenge,
): TotpChallengeResource {
  return {
    '@type': 'TotpChallenge',
    challengeToken: challenge.challengeToken,
    expiresIn: challenge.expiresInSeconds,
  };
}
