import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { EventsService } from '../../../events/events.service';
import type { ProfileType } from '../../users/profile-type';
import { UserProfilesService } from '../../users/user-profiles.service';
import { UsersService } from '../../users/users.service';
import { RefreshTokensService } from '../refresh-tokens.service';
import { TotpRecoveryCode } from './entities/totp-recovery-code.entity';
import { UserTotp } from './entities/user-totp.entity';
import {
  InvalidTotpCodeError,
  TotpAlreadyEnabledError,
  TotpNotEnabledError,
} from './errors/totp.errors';
import { generateRecoveryCodes } from './recovery-code';
import {
  findMatchingStep,
  generateSecret,
  toBase32,
  toOtpauthUri,
} from './totp-code';
import { TotpSecretsService } from './totp-secrets.service';

// Con qué se demuestra el segundo factor: el código de la app o uno de
// recuperación
export interface TotpProof {
  code?: string;
  recoveryCode?: string;
}

export interface TotpStatus {
  isEnabled: boolean;
  // Los administradores no entran en el panel sin él (ADMIN_TOTP_REQUIRED)
  isRequired: boolean;
  enabledAt: Date | null;
  recoveryCodesLeft: number;
}

export interface TotpEnrollment {
  secret: string;
  otpauthUri: string;
}

interface TotpConfirmation {
  code: string;
  // El de la sesión desde la que se activa: es la única que sigue abierta
  refreshToken: string;
}

// El doble factor de una cuenta: prepararlo, activarlo, comprobarlo y
// quitarlo. No cuenta los fallos ni comprueba la contraseña: eso lo hace quien
// llama (TotpAccountService y TotpLoginService)
@Injectable()
export class TotpService implements OnModuleInit {
  private readonly isRequired: boolean;

  constructor(
    private readonly dataSource: DataSource,
    private readonly secrets: TotpSecretsService,
    private readonly refreshTokens: RefreshTokensService,
    private readonly eventsService: EventsService,
    private readonly userProfiles: UserProfilesService,
    private readonly usersService: UsersService,
    configService: ConfigService,
  ) {
    this.isRequired = configService.getOrThrow<boolean>('adminTotpRequired');
  }

  // Al dejar de ser administrador o eliminar la cuenta, su doble factor se
  // borra en la misma transacción: ya no podría quitarlo desde el panel
  onModuleInit(): void {
    this.userProfiles.onProfileChanged(async (manager, change) => {
      if (change.profile === 'admin' && !change.isActive) {
        await this.remove(manager, change.userId);
      }
    });
    this.usersService.onUserDeactivating(async (manager, userId) => {
      await this.remove(manager, userId);
    });
  }

  async isEnabled(userId: string): Promise<boolean> {
    return (await this.getStatus(userId)).isEnabled;
  }

  // Es administrador, el doble factor es obligatorio y aún no lo ha activado
  async isSetupRequired(
    userId: string,
    activeProfiles: ProfileType[],
  ): Promise<boolean> {
    return (
      this.isRequired &&
      activeProfiles.includes('admin') &&
      !(await this.isEnabled(userId))
    );
  }

  async getStatus(userId: string): Promise<TotpStatus> {
    const { manager } = this.dataSource;
    const totp = await manager.findOneBy(UserTotp, { userId });
    const enabledAt = totp?.enabledAt ?? null;
    return {
      isEnabled: enabledAt !== null,
      isRequired: this.isRequired,
      enabledAt,
      recoveryCodesLeft: await manager.countBy(TotpRecoveryCode, {
        userId,
        usedAt: IsNull(),
      }),
    };
  }

  // Prepara un secreto nuevo, que sustituye al que estuviera sin confirmar. Una
  // sola sentencia: nunca pisa el de un doble factor ya activado
  async start(userId: string, email: string): Promise<TotpEnrollment> {
    const secret = generateSecret();
    const saved = await this.dataSource.query<unknown[]>(
      `INSERT INTO user_totp (user_id, secret_encrypted)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE
         SET secret_encrypted = EXCLUDED.secret_encrypted, created_at = now()
         WHERE user_totp.enabled_at IS NULL
       RETURNING user_id`,
      [userId, this.secrets.encrypt(secret, userId)],
    );
    if (saved.length === 0) {
      throw new TotpAlreadyEnabledError();
    }
    return {
      secret: toBase32(secret),
      otpauthUri: toOtpauthUri(secret, email),
    };
  }

  // Activa el doble factor con el primer código de la app, cierra las demás
  // sesiones y devuelve los códigos de recuperación, que no se vuelven a ver
  async confirm(
    userId: string,
    { code, refreshToken }: TotpConfirmation,
  ): Promise<string[]> {
    return this.dataSource.transaction(async (manager) => {
      const totp = await this.lock(manager, userId);
      if (totp === null) {
        throw new TotpNotEnabledError();
      }
      if (totp.enabledAt !== null) {
        throw new TotpAlreadyEnabledError();
      }
      if (!(await this.useAppCode(manager, totp, code))) {
        throw new InvalidTotpCodeError();
      }
      await manager.update(UserTotp, { userId }, { enabledAt: new Date() });
      const recoveryCodes = generateRecoveryCodes();
      await manager.insert(
        TotpRecoveryCode,
        recoveryCodes.map((recoveryCode) => ({
          userId,
          codeHash: this.secrets.hashRecoveryCode(recoveryCode),
        })),
      );
      await this.refreshTokens.revokeOtherSessionsOfUser(
        manager,
        userId,
        refreshToken,
      );
      await this.recordEvent(manager, 'user.totp_enabled', userId);
      return recoveryCodes;
    });
  }

  // Segundo paso del login: gasta el código. La fila se bloquea para que dos
  // peticiones a la vez no usen el mismo
  async verify(userId: string, proof: TotpProof): Promise<void> {
    await this.dataSource.transaction((manager) =>
      this.verifyEnabled(manager, userId, proof),
    );
  }

  async disable(userId: string, proof: TotpProof): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await this.verifyEnabled(manager, userId, proof);
      await this.remove(manager, userId);
    });
  }

  // Sin código: lo usa npm run reset-totp si se pierden el móvil y los códigos
  // de recuperación. Devuelve si había algo que quitar
  async reset(userId: string): Promise<boolean> {
    return this.dataSource.transaction((manager) =>
      this.remove(manager, userId),
    );
  }

  private async verifyEnabled(
    manager: EntityManager,
    userId: string,
    { code, recoveryCode }: TotpProof,
  ): Promise<void> {
    const totp = await this.lock(manager, userId);
    if (totp === null || totp.enabledAt === null) {
      throw new TotpNotEnabledError();
    }
    const isValid =
      recoveryCode === undefined
        ? await this.useAppCode(manager, totp, code ?? '')
        : await this.useRecoveryCode(manager, userId, recoveryCode);
    if (!isValid) {
      throw new InvalidTotpCodeError();
    }
  }

  private lock(
    manager: EntityManager,
    userId: string,
  ): Promise<UserTotp | null> {
    return manager.findOne(UserTotp, {
      where: { userId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  private async useAppCode(
    manager: EntityManager,
    totp: UserTotp,
    code: string,
  ): Promise<boolean> {
    const step = findMatchingStep({
      secret: this.secrets.decrypt(totp.secretEncrypted, totp.userId),
      code,
      now: new Date(),
      lastUsedStep: totp.lastUsedStep,
    });
    if (step === null) {
      return false;
    }
    await manager.update(
      UserTotp,
      { userId: totp.userId },
      { lastUsedStep: step },
    );
    return true;
  }

  private async useRecoveryCode(
    manager: EntityManager,
    userId: string,
    recoveryCode: string,
  ): Promise<boolean> {
    const { affected } = await manager.update(
      TotpRecoveryCode,
      {
        userId,
        codeHash: this.secrets.hashRecoveryCode(recoveryCode),
        usedAt: IsNull(),
      },
      { usedAt: new Date() },
    );
    return affected === 1;
  }

  // Los códigos de recuperación caen en cascada. Solo hay evento si estaba
  // activado, no si se dejó a medias
  private async remove(
    manager: EntityManager,
    userId: string,
  ): Promise<boolean> {
    const totp = await this.lock(manager, userId);
    if (totp === null) {
      return false;
    }
    await manager.delete(UserTotp, { userId });
    if (totp.enabledAt !== null) {
      await this.recordEvent(manager, 'user.totp_disabled', userId);
    }
    return totp.enabledAt !== null;
  }

  private recordEvent(
    manager: EntityManager,
    type: 'user.totp_enabled' | 'user.totp_disabled',
    userId: string,
  ): Promise<unknown> {
    return this.eventsService.record(manager, {
      type,
      sourceEntityId: userId,
      payload: {},
    });
  }
}
