import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JsonWebTokenError, JwtService } from '@nestjs/jwt';
import { User } from '../../users/entities/user.entity';
import { UsersService } from '../../users/users.service';
import { LoginAttemptsService } from '../login-attempts.service';
import {
  InvalidTotpCodeError,
  TotpChallengeExpiredError,
  TotpNotEnabledError,
} from './errors/totp.errors';
import { TotpProof, TotpService } from './totp.service';

const CHALLENGE_TTL_SECONDS = 5 * 60;

// Lo que responde el login en vez de la sesión si la cuenta tiene doble factor
export interface TotpChallenge {
  challengeToken: string;
  expiresInSeconds: number;
}

// Segundo paso del login. El token que une los dos pasos solo dice que la
// contraseña era correcta. Se firma con una clave propia, derivada de
// JWT_SECRET: el guard de la API lo rechaza por la firma, así que nunca sirve
// como token de acceso (ni al revés)
@Injectable()
export class TotpLoginService {
  private readonly challengeSecret: string;

  constructor(
    private readonly totp: TotpService,
    private readonly usersService: UsersService,
    private readonly loginAttempts: LoginAttemptsService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.challengeSecret = createHmac(
      'sha256',
      configService.getOrThrow<string>('jwt.secret'),
    )
      .update('totp-challenge')
      .digest('hex');
  }

  // null si la cuenta no tiene doble factor
  async createChallenge(userId: string): Promise<TotpChallenge | null> {
    if (!(await this.totp.isEnabled(userId))) {
      return null;
    }
    return {
      challengeToken: await this.jwtService.signAsync(
        { sub: userId },
        { secret: this.challengeSecret, expiresIn: CHALLENGE_TTL_SECONDS },
      ),
      expiresInSeconds: CHALLENGE_TTL_SECONDS,
    };
  }

  // El usuario que ha superado los dos pasos. El contador de fallos se pone a
  // cero aquí y no tras la contraseña: quien la sepa no puede ir probando
  // códigos sin límite
  async complete(challengeToken: string, proof: TotpProof): Promise<User> {
    const userId = await this.readChallenge(challengeToken);
    const user = await this.usersService.findById(userId);
    if (user?.deactivatedAt !== null || user.disabledAt !== null) {
      throw new TotpChallengeExpiredError();
    }
    await this.loginAttempts.guard(user.email, {
      action: () => this.verify(userId, proof),
      isFailure: (error) => error instanceof InvalidTotpCodeError,
    });
    return user;
  }

  // Si lo ha desactivado entre los dos pasos, se vuelve a empezar
  private async verify(userId: string, proof: TotpProof): Promise<void> {
    try {
      await this.totp.verify(userId, proof);
    } catch (error) {
      throw error instanceof TotpNotEnabledError
        ? new TotpChallengeExpiredError()
        : error;
    }
  }

  private async readChallenge(token: string): Promise<string> {
    try {
      const { sub } = await this.jwtService.verifyAsync<{ sub: string }>(
        token,
        { secret: this.challengeSecret },
      );
      return sub;
    } catch (error) {
      // Caducado, mal formado o con otra firma
      if (error instanceof JsonWebTokenError) {
        throw new TotpChallengeExpiredError();
      }
      throw error;
    }
  }
}
