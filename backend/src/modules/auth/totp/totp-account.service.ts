import { Injectable } from '@nestjs/common';
import { compare } from 'bcryptjs';
import { ProfileRequiredError } from '../../../shared/auth/profile-required.error';
import { User } from '../../users/entities/user.entity';
import { UserNotFoundError } from '../../users/errors/user-not-found.error';
import { UsersService } from '../../users/users.service';
import { InvalidCredentialsError } from '../errors/invalid-credentials.error';
import { LoginAttemptsService } from '../login-attempts.service';
import {
  InvalidTotpCodeError,
  PasswordConfirmationRequiredError,
} from './errors/totp.errors';
import {
  TotpEnrollment,
  TotpProof,
  TotpService,
  TotpStatus,
} from './totp.service';

interface PasswordConfirmation {
  password?: string;
  isPasswordRecent: boolean;
}

// Gestionar mi doble factor con la sesión abierta. Los fallos de la contraseña
// y de los códigos cuentan en el mismo límite que los del login: una sesión
// abierta no sirve para probar sin fin
@Injectable()
export class TotpAccountService {
  constructor(
    private readonly totp: TotpService,
    private readonly usersService: UsersService,
    private readonly loginAttempts: LoginAttemptsService,
  ) {}

  async getStatus(userId: string): Promise<TotpStatus> {
    await this.getAdmin(userId);
    return this.totp.getStatus(userId);
  }

  // Pide la contraseña, salvo si la acaba de escribir al entrar: quien
  // encuentre la sesión abierta no puede activarlo con su móvil y dejar fuera
  // al dueño
  async start(
    userId: string,
    { password, isPasswordRecent }: PasswordConfirmation,
  ): Promise<TotpEnrollment> {
    const { email } = await this.getAdmin(userId);
    if (password !== undefined) {
      await this.checkPassword(email, password);
    } else if (!isPasswordRecent) {
      throw new PasswordConfirmationRequiredError();
    }
    return this.totp.start(userId, email);
  }

  private async checkPassword(email: string, password: string): Promise<void> {
    await this.loginAttempts.assertNotLocked(email);
    const user = await this.usersService.findByEmailWithPassword(email);
    if (user === null || !(await compare(password, user.passwordHash))) {
      await this.loginAttempts.recordFailure(email);
      throw new InvalidCredentialsError();
    }
  }

  confirm(
    userId: string,
    confirmation: { code: string; refreshToken: string },
  ): Promise<string[]> {
    return this.countingFailures(userId, () =>
      this.totp.confirm(userId, confirmation),
    );
  }

  disable(userId: string, proof: TotpProof): Promise<void> {
    return this.countingFailures(userId, () =>
      this.totp.disable(userId, proof),
    );
  }

  // Para npm run reset-totp. Devuelve si la cuenta existía y lo tenía activado
  async resetByEmail(email: string): Promise<boolean> {
    const user = await this.usersService.findByEmail(email);
    return user !== null && (await this.totp.reset(user.id));
  }

  private async countingFailures<T>(
    userId: string,
    action: () => Promise<T>,
  ): Promise<T> {
    const { email } = await this.getAdmin(userId);
    return this.loginAttempts.guard(email, {
      action,
      isFailure: (error) => error instanceof InvalidTotpCodeError,
    });
  }

  // El perfil se mira en la base de datos y no en el token: hasta activar el
  // doble factor obligatorio, el token no lleva el de administrador
  private async getAdmin(userId: string): Promise<User> {
    const user = await this.usersService.findById(userId);
    if (user?.deactivatedAt !== null) {
      throw new UserNotFoundError(userId);
    }
    if (!this.usersService.getActiveProfiles(user).includes('admin')) {
      throw new ProfileRequiredError(['admin']);
    }
    return user;
  }
}
