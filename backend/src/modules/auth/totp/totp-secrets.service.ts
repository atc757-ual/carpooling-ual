import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeRecoveryCode } from './recovery-code';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
// 96 bits, el tamaño recomendado para GCM; uno nuevo en cada cifrado
const IV_BYTES = 12;
const TAG_BYTES = 16;

// Protege lo que guarda el doble factor. El secreto va cifrado y no con hash,
// como la contraseña: hace falta el original para calcular el código. La clave
// (TOTP_ENCRYPTION_KEY) está fuera de la base de datos: una copia robada de
// esta no sirve para entrar
@Injectable()
export class TotpSecretsService {
  private readonly encryptionKey: Buffer;
  private readonly hashKey: Buffer;

  constructor(configService: ConfigService) {
    const key = configService.getOrThrow<string>('totpEncryptionKey');
    this.encryptionKey = deriveKey(key, 'totp-secret');
    this.hashKey = deriveKey(key, 'totp-recovery-code');
  }

  // IV, etiqueta y texto cifrado, en base64. El id del usuario va autenticado:
  // el secreto de una cuenta no se puede copiar en la fila de otra
  encrypt(secret: Buffer, userId: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.encryptionKey, iv);
    cipher.setAAD(Buffer.from(userId));
    const encrypted = Buffer.concat([cipher.update(secret), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString(
      'base64',
    );
  }

  // Falla si se ha tocado el dato o si la clave no es la que lo cifró
  decrypt(stored: string, userId: string): Buffer {
    const bytes = Buffer.from(stored, 'base64');
    const iv = bytes.subarray(0, IV_BYTES);
    const tag = bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const decipher = createDecipheriv(ALGORITHM, this.encryptionKey, iv, {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(userId));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]);
  }

  // HMAC del código de recuperación, como en email_codes
  hashRecoveryCode(code: string): string {
    return createHmac('sha256', this.hashKey)
      .update(normalizeRecoveryCode(code))
      .digest('hex');
  }
}

// Una clave distinta para cada uso a partir de la de la configuración
function deriveKey(key: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync('sha256', key, '', purpose, KEY_BYTES));
}
