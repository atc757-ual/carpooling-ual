import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { RECOVERY_CODE_PATTERN } from '../recovery-code';

const APP_CODE_PATTERN = /^\d{6}$/;

// Cuerpo de POST /api/users/me/totp
export class StartTotpDto {
  @ApiPropertyOptional({
    example: 'carpooling',
    description: 'Not needed with the access token returned by the login',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  password?: string;
}

// Cuerpo de POST /api/users/me/totp/confirm
export class ConfirmTotpDto {
  @ApiProperty({ pattern: APP_CODE_PATTERN.source, example: '123456' })
  @IsString()
  @Matches(APP_CODE_PATTERN, { message: 'code must be 6 digits' })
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
    pattern: APP_CODE_PATTERN.source,
    example: '123456',
    description: 'Code of the authenticator app. Required without recoveryCode',
  })
  @ValidateIf((dto: TotpProofDto) => dto.recoveryCode === undefined)
  @IsString()
  @Matches(APP_CODE_PATTERN, { message: 'code must be 6 digits' })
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
