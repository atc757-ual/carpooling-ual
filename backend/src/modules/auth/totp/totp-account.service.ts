import { Injectable } from '@nestjs/common';
import { UsersService } from '../../users/users.service';
import { LoginAttemptsService } from '../login-attempts.service';
import { InvalidTotpCodeError } from './errors/totp.errors';
import { getTotpAdmin } from './totp-admin';
import { TotpProof, TotpService, TotpStatus } from './totp.service';

// Gestionar mi doble factor con la sesión abierta (empezar a activarlo, en
// TotpSetupService). Los fallos de los códigos cuentan en el mismo límite que
// los del login: una sesión abierta no sirve para probar sin fin
@Injectable()
export class TotpAccountService {
  constructor(
    private readonly totp: TotpService,
    private readonly usersService: UsersService,
    private readonly loginAttempts: LoginAttemptsService,
  ) {}

  async getStatus(userId: string): Promise<TotpStatus> {
    await getTotpAdmin(this.usersService, userId);
    return this.totp.getStatus(userId);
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
    const { email } = await getTotpAdmin(this.usersService, userId);
    return this.loginAttempts.guard(email, {
      action,
      isFailure: (error) => error instanceof InvalidTotpCodeError,
    });
  }
}
