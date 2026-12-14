import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../../audit/audit.module';
import { EventsModule } from '../../events/events.module';
import { UsersModule } from '../users/users.module';
import { AccountDeletionController } from './account-deletion.controller';
import { AccountDeletionService } from './account-deletion.service';
import { DataExportCodesService } from './data-export-codes.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MailModule } from '../../shared/mail/mail.module';
import { SmsModule } from '../../shared/sms/sms.module';
import { EmailCodesService } from './email-codes.service';
import { EmailVerificationService } from './email-verification.service';
import { EmailCode } from './entities/email-code.entity';
import { PendingRegistration } from './entities/pending-registration.entity';
import { LoginAttemptsService } from './login-attempts.service';
import { PendingRegistrationsService } from './pending-registrations.service';
import { PasswordResetController } from './password-reset.controller';
import { PasswordResetService } from './password-reset.service';
import { PhoneVerificationController } from './phone-verification.controller';
import { PhoneVerificationService } from './phone-verification.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { ProfilesGuard } from './guards/profiles.guard';
import { RefreshTokensService } from './refresh-tokens.service';
import { OtpSendLimitsService } from './otp-send-limits.service';
import { TotpRecoveryCode } from './totp/entities/totp-recovery-code.entity';
import { UserTotp } from './totp/entities/user-totp.entity';
import { TotpAccountService } from './totp/totp-account.service';
import { TotpAdminController } from './totp/totp-admin.controller';
import { TotpController } from './totp/totp.controller';
import { TotpLoginService } from './totp/totp-login.service';
import { TotpResetService } from './totp/totp-reset.service';
import { TotpSecretsService } from './totp/totp-secrets.service';
import { TotpSetupService } from './totp/totp-setup.service';
import { TotpService } from './totp/totp.service';

@Module({
  imports: [
    // Da acceso a UsersService, lo único que exporta el módulo users
    UsersModule,
    EventsModule,
    AuditModule,
    // Envío de correos y SMS (códigos de verificación y de recuperación)
    MailModule,
    SmsModule,
    // Tablas propias de este módulo: sesiones, códigos enviados por correo,
    // registros pendientes de verificar y doble factor
    TypeOrmModule.forFeature([
      RefreshToken,
      EmailCode,
      PendingRegistration,
      UserTotp,
      TotpRecoveryCode,
    ]),
    // Configura el JwtService con el secreto y la duración del token del .env
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('jwt.secret'),
        signOptions: {
          expiresIn:
            configService.getOrThrow<number>('jwt.accessTtlMinutes') * 60,
        },
      }),
    }),
  ],
  controllers: [
    AuthController,
    PasswordResetController,
    PhoneVerificationController,
    AccountDeletionController,
    TotpController,
    TotpAdminController,
  ],
  providers: [
    AuthService,
    PendingRegistrationsService,
    RefreshTokensService,
    EmailCodesService,
    OtpSendLimitsService,
    EmailVerificationService,
    LoginAttemptsService,
    PasswordResetService,
    PhoneVerificationService,
    AccountDeletionService,
    DataExportCodesService,
    TotpSecretsService,
    TotpService,
    TotpSetupService,
    TotpAccountService,
    TotpResetService,
    TotpLoginService,
    // Guards globales (se aplican a toda la API, en este orden): primero el
    // token (salvo @Public) y después los perfiles (@Profiles)
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ProfilesGuard },
  ],
  // El código de «Descargar mis datos», para el módulo data-export, y si un
  // administrador tiene el doble factor, para su ficha del panel
  exports: [DataExportCodesService, TotpService],
})
export class AuthModule {}
