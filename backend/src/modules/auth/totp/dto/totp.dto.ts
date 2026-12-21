import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { RECOVERY_CODE_PATTERN } from '../recovery-code';

// El código de la app y el del correo: 6 cifras
const CODE_PATTERN = /^\d{6}$/;

// Cuerpo de POST /api/users/me/totp/email-code
export class RequestTotpEmailCodeDto {
  @ApiPropertyOptional({
    example: 'carpooling',
    description: 'Not needed with the access token returned by the login',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  password?: string;
}

// Cuerpo de POST /api/users/me/totp
export class StartTotpDto {
  @ApiProperty({
    pattern: CODE_PATTERN.source,
    example: '123456',
    description: 'The code sent by email',
  })
  @IsString()
  @Matches(CODE_PATTERN, { message: 'emailCode must be 6 digits' })
  emailCode!: string;
}

// Cuerpo de POST /api/users/{id}/totp/reset (RF-25)
export class ResetTotpDto {
  @ApiProperty({
    minLength: 10,
    maxLength: 500,
    example: 'Lost the phone; identity confirmed in person',
    description: 'Why the admin makes the change (audit)',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(10, 500)
  reason!: string;
}

// Cuerpo de POST /api/users/me/totp/confirm
export class ConfirmTotpDto {
  @ApiProperty({ pattern: CODE_PATTERN.source, example: '123456' })
  @IsString()
  @Matches(CODE_PATTERN, { message: 'code must be 6 digits' })
  code!: string;

  @ApiProperty({
    description:
      'Refresh token of the current session, the only one that stays open',
    maxLength: 128,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  refreshToken!: string;
}

// El código de la app o uno de recuperación. Cuerpo de
// POST /api/users/me/totp/disable
export class TotpProofDto {
  @ApiPropertyOptional({
    pattern: CODE_PATTERN.source,
    example: '123456',
    description: 'Code of the authenticator app. Required without recoveryCode',
  })
  @ValidateIf((dto: TotpProofDto) => dto.recoveryCode === undefined)
  @IsString()
  @Matches(CODE_PATTERN, { message: 'code must be 6 digits' })
  code?: string;

  @ApiPropertyOptional({
    example: 'ABCDE-FGHIJ',
    description: 'Single-use recovery code, instead of code',
  })
  @ValidateIf((dto: TotpProofDto) => dto.recoveryCode !== undefined)
  @IsString()
  @Matches(RECOVERY_CODE_PATTERN, {
    message: 'recoveryCode must look like ABCDE-FGHIJ',
  })
  recoveryCode?: string;
}

// Cuerpo de POST /api/auth/login/totp
export class TotpLoginDto extends TotpProofDto {
  @ApiProperty({ description: 'The challengeToken returned by the login' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  challengeToken!: string;
}
