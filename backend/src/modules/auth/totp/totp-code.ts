import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Códigos de un solo uso por tiempo (TOTP, RFC 6238) con los valores que usan
// las apps autenticadoras: HMAC-SHA1, pasos de 30 s y 6 cifras. Funciones
// puras, sin dependencias: solo el crypto de Node

const STEP_SECONDS = 30;
const DIGITS = 6;
// Pasos de margen a cada lado, por si el reloj del móvil va desfasado
const ALLOWED_DRIFT_STEPS = 1;
// 160 bits, lo que recomienda el RFC 4226: 32 caracteres en base32
const SECRET_BYTES = 20;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const ISSUER = 'Carpooling UAL';

export function generateSecret(): Buffer {
  return randomBytes(SECRET_BYTES);
}

// Base32 (RFC 4648) sin relleno: como se escribe la clave en las apps
export function toBase32(bytes: Buffer): string {
  const bits = [...bytes]
    .map((byte) => byte.toString(2).padStart(8, '0'))
    .join('');
  return (bits.match(/.{1,5}/g) ?? [])
    .map((chunk) => BASE32_ALPHABET[Number.parseInt(chunk.padEnd(5, '0'), 2)])
    .join('');
}

// La URI que lleva el QR
export function toOtpauthUri(secret: Buffer, email: string): string {
  const label = `${encodeURIComponent(ISSUER)}:${encodeURIComponent(email)}`;
  return `otpauth://totp/${label}?secret=${toBase32(secret)}&issuer=${encodeURIComponent(ISSUER)}`;
}

export function stepAt(date: Date): number {
  return Math.floor(date.getTime() / 1000 / STEP_SECONDS);
}

// El código de un paso (RFC 4226, sección 5.3)
export function codeOfStep(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', secret).update(counter).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const value = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 10 ** DIGITS).padStart(DIGITS, '0');
}

interface CodeCheck {
  secret: Buffer;
  code: string;
  now: Date;
  // El último paso con el que se entró: sus códigos y los anteriores ya no valen
  lastUsedStep: number | null;
}

// El paso al que corresponde el código, o null si no vale: es incorrecto, está
// fuera de margen o ya se usó
export function findMatchingStep(check: CodeCheck): number | null {
  const current = stepAt(check.now);
  let matchingStep: number | null = null;
  for (
    let drift = -ALLOWED_DRIFT_STEPS;
    drift <= ALLOWED_DRIFT_STEPS;
    drift++
  ) {
    const step = current + drift;
    const isUnused = check.lastUsedStep === null || step > check.lastUsedStep;
    // Se comparan siempre todos, en tiempo constante
    if (isSameCode(codeOfStep(check.secret, step), check.code) && isUnused) {
      matchingStep = step;
    }
  }
  return matchingStep;
}

function isSameCode(expected: string, received: string): boolean {
  const [a, b] = [Buffer.from(expected), Buffer.from(received)];
  return a.length === b.length && timingSafeEqual(a, b);
}
