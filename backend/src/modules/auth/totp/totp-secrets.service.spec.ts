import { ConfigService } from '@nestjs/config';
import { TotpSecretsService } from './totp-secrets.service';

const KEY = 'test-only-totp-key-with-at-least-32-chars';

function createService(key = KEY): TotpSecretsService {
  return new TotpSecretsService({
    getOrThrow: () => key,
  } as unknown as ConfigService);
}

describe('TotpSecretsService', () => {
  const secret = Buffer.from('12345678901234567890');
  const service = createService();

  it('recovers the secret it encrypted', () => {
    const stored = service.encrypt(secret, 'user-1');

    expect(service.decrypt(stored, 'user-1').equals(secret)).toBe(true);
  });

  it('never stores the secret as it is nor repeats the result', () => {
    const stored = service.encrypt(secret, 'user-1');

    expect(Buffer.from(stored, 'base64').includes(secret)).toBe(false);
    expect(service.encrypt(secret, 'user-1')).not.toBe(stored);
  });

  it('cannot be read in the row of another user', () => {
    const stored = service.encrypt(secret, 'user-1');

    expect(() => service.decrypt(stored, 'user-2')).toThrow();
  });

  it('cannot be read with another key', () => {
    const stored = service.encrypt(secret, 'user-1');
    const other = createService('another-key-with-at-least-32-characters');

    expect(() => other.decrypt(stored, 'user-1')).toThrow();
  });

  it('detects that the stored value has been changed', () => {
    const bytes = Buffer.from(service.encrypt(secret, 'user-1'), 'base64');
    bytes[bytes.length - 1] ^= 1;

    expect(() => service.decrypt(bytes.toString('base64'), 'user-1')).toThrow();
  });

  it('hashes a recovery code the same way however it is typed', () => {
    const hash = service.hashRecoveryCode('ABCDE-FGHIJ');

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(service.hashRecoveryCode('abcde fghij')).toBe(hash);
    expect(service.hashRecoveryCode('ABCDE-FGHIK')).not.toBe(hash);
  });
});
