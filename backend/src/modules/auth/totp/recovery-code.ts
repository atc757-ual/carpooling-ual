import { randomBytes } from 'node:crypto';
import { toBase32 } from './totp-code';

const RECOVERY_CODES = 8;
// 50 bits: 10 caracteres en base32, «ABCDE-FGHIJ»
const CODE_LENGTH = 10;

// Como se escriba: en minúsculas, con espacios o sin el guion
export const RECOVERY_CODE_PATTERN = /^\s*[a-z2-7]{5}[\s-]?[a-z2-7]{5}\s*$/i;

export function generateRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODES }, () => {
    const code = toBase32(randomBytes(CODE_LENGTH)).slice(0, CODE_LENGTH);
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  });
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z2-7]/g, '');
}
