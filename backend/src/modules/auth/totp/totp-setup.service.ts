import { Injectable, Logger } from '@nestjs/common';
import { compare } from 'bcryptjs';
import { MailSender } from '../../../shared/mail/mail-sender';
import type { User } from '../../users/entities/user.entity';
import { UsersService } from '../../users/users.service';
import { CODE_TTL_MINUTES, EmailCodesService } from '../email-codes.service';
import { InvalidCredentialsError } from '../errors/invalid-credentials.error';
import { LoginAttemptsService } from '../login-attempts.service';
import { buildCodeMail } from '../mail/code-mail';
import { OtpSendLimitsService } from '../otp-send-limits.service';
import { PasswordConfirmationRequiredError } from './errors/totp.errors';
import { getTotpAdmin } from './totp-admin';
import { generateSecret, toBase32, toOtpauthUri } from './totp-code';
import { TotpService } from './totp.service';

export interface TotpEnrollment {
  secret: string;
  otpauthUri: string;
}

interface PasswordConfirmation {
  password?: string;
  isPasswordRecent: boolean;
}

// Empezar a activar el doble factor: primero la contraseña, que envía un código
// al correo de la cuenta, y con ese código se enseña el QR. Se pide siempre,
// también tras un restablecimiento: con la contraseña robada no basta para
// adelantarse al dueño
@Injectable()
export class TotpSetupService {
  private readonly logger = new Logger(TotpSetupService.name);

  constructor(
    private readonly totp: TotpService,
    private readonly usersService: UsersService,
    private readonly loginAttempts: LoginAttemptsService,
    private readonly emailCodes: EmailCodesService,
    private readonly otpSendLimits: OtpSendLimitsService,
    private readonly mailSender: MailSender,
  ) {}

  // Pide la contraseña, salvo si la acaba de escribir al entrar: quien
  // encuentre la sesión abierta no puede activarlo con su móvil y dejar fuera
  // al dueño
  async requestCode(
    userId: string,
    { password, isPasswordRecent }: PasswordConfirmation,
  ): Promise<void> {
    const user = await getTotpAdmin(this.usersService, userId);
    if (password !== undefined) {
      await this.checkPassword(user.email, password);
    } else if (!isPasswordRecent) {
      throw new PasswordConfirmationRequiredError();
    }
    await this.totp.assertNotEnabled(userId);
    await this.otpSendLimits.registerSendAttempt(user.email);
    const code = await this.emailCodes.issue(userId, 'totp_setup');
    if (code !== null) {
      await this.sendCode(user, code);
    }
  }

  // El código ya demuestra la contraseña: sin ella no se envía. Se gasta en la
  // misma transacción que guarda la clave nueva
  async start(userId: string, emailCode: string): Promise<TotpEnrollment> {
    const { email } = await getTotpAdmin(this.usersService, userId);
    await this.otpSendLimits.assertNotLocked(email);
    const secret = generateSecret();
    await this.emailCodes.consume(userId, {
      purpose: 'totp_setup',
      code: emailCode,
      onValid: (manager) => this.totp.start(manager, userId, secret),
    });
    return {
      secret: toBase32(secret),
      otpauthUri: toOtpauthUri(secret, email),
    };
  }

  private async checkPassword(email: string, password: string): Promise<void> {
    await this.loginAttempts.assertNotLocked(email);
    const user = await this.usersService.findByEmailWithPassword(email);
    if (user === null || !(await compare(password, user.passwordHash))) {
      await this.loginAttempts.recordFailure(email);
      throw new InvalidCredentialsError();
    }
  }

  private async sendCode(user: User, code: string): Promise<void> {
    try {
      await this.mailSender.send(
        buildCodeMail('totpSetup', {
          to: user.email,
          name: user.firstName,
          code,
          expiresInMinutes: CODE_TTL_MINUTES,
          language: user.language,
        }),
      );
    } catch (error) {
      this.logger.error(
        'Could not send a two-factor setup code',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
