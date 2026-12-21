import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../../../audit/audit.service';
import { MailSender } from '../../../shared/mail/mail-sender';
import type { User } from '../../users/entities/user.entity';
import { UserNotFoundError } from '../../users/errors/user-not-found.error';
import { PrincipalAdminService } from '../../users/principal-admin.service';
import { UsersService } from '../../users/users.service';
import { buildTotpResetMail } from '../mail/totp-reset-mail';
import { RefreshTokensService } from '../refresh-tokens.service';
import {
  CannotResetOwnTotpError,
  TotpNotEnabledError,
} from './errors/totp.errors';
import { TotpService } from './totp.service';

// Restablecer desde el panel el doble factor de un administrador que ha perdido
// el móvil y los códigos de recuperación (RF-25). Solo el principal, y nunca el
// suyo: quien encontrara su sesión abierta se lo quitaría sin ningún código
@Injectable()
export class TotpResetService {
  private readonly logger = new Logger(TotpResetService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly totp: TotpService,
    private readonly usersService: UsersService,
    private readonly principalAdmin: PrincipalAdminService,
    private readonly refreshTokens: RefreshTokensService,
    private readonly audit: AuditService,
    private readonly mailSender: MailSender,
  ) {}

  async reset(
    adminId: string,
    { userId, reason }: { userId: string; reason: string },
  ): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (user?.deactivatedAt !== null) {
      throw new UserNotFoundError(userId);
    }
    await this.dataSource.transaction(async (manager) => {
      await this.principalAdmin.assertIsPrincipal(manager, adminId);
      if (userId === adminId) {
        throw new CannotResetOwnTotpError();
      }
      // Solo los administradores lo tienen. A medias no hay nada que quitar
      if (!(await this.totp.remove(manager, userId))) {
        throw new TotpNotEnabledError();
      }
      await this.refreshTokens.revokeAllOfUser(manager, userId);
      await this.audit.record(manager, {
        adminId,
        action: 'totp.reset',
        targetUserId: userId,
        reason,
      });
    });
    await this.tell(user);
  }

  // Un fallo al enviar el aviso no deshace el cambio: se registra en el log, sin
  // el correo (dato personal)
  private async tell(user: User): Promise<void> {
    try {
      await this.mailSender.send(
        buildTotpResetMail({
          to: user.email,
          name: user.firstName,
          language: user.language,
        }),
      );
    } catch (error) {
      this.logger.error(
        'Could not send a two-factor reset email',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
