import { Injectable, Logger } from '@nestjs/common';
import { MailSender } from '../../shared/mail/mail-sender';
import { User } from '../users/entities/user.entity';
import { UserNotFoundError } from '../users/errors/user-not-found.error';
import { UsersService } from '../users/users.service';
import { CODE_TTL_MINUTES, EmailCodesService } from './email-codes.service';
import { buildCodeMail } from './mail/code-mail';
import { OtpSendLimitsService } from './otp-send-limits.service';

// El código por correo de «Descargar mis datos» (propósito data_export), con
// las mismas reglas y el mismo límite de envíos que eliminar la cuenta. Lo
// usa el módulo data-export, que es quien reúne los datos
@Injectable()
export class DataExportCodesService {
  private readonly logger = new Logger(DataExportCodesService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly emailCodes: EmailCodesService,
    private readonly mailSender: MailSender,
    private readonly otpSendLimits: OtpSendLimitsService,
  ) {}

  async requestCode(userId: string): Promise<void> {
    const user = await this.activeUser(userId);
    await this.otpSendLimits.registerSendAttempt(user.email);
    const code = await this.emailCodes.issue(user.id, 'data_export');
    if (code !== null) {
      await this.sendCode(user, code);
    }
  }

  // Gasta el código si es correcto (un solo uso); si no, lanza el error del
  // código y cuenta el fallo
  async consumeCode(userId: string, code: string): Promise<void> {
    const user = await this.activeUser(userId);
    await this.otpSendLimits.assertNotLocked(user.email);
    await this.emailCodes.consume(user.id, {
      purpose: 'data_export',
      code,
      onValid: () => Promise.resolve(),
    });
  }

  private async activeUser(userId: string): Promise<User> {
    const user = await this.usersService.findById(userId);
    if (user?.deactivatedAt !== null) {
      throw new UserNotFoundError(userId);
    }
    return user;
  }

  private async sendCode(user: User, code: string): Promise<void> {
    try {
      await this.mailSender.send(
        buildCodeMail('dataExport', {
          to: user.email,
          name: user.firstName,
          code,
          expiresInMinutes: CODE_TTL_MINUTES,
          language: user.language,
        }),
      );
    } catch (error) {
      this.logger.error(
        'Could not send a data export code',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
