import {
  codeOfStep,
  findMatchingStep,
  generateSecret,
  stepAt,
  toBase32,
  toOtpauthUri,
} from './totp-code';

// Clave y resultados de los vectores de prueba del RFC 6238 (apéndice B), con
// las 6 últimas cifras de las 8 que trae
const RFC_SECRET = Buffer.from('12345678901234567890');
const NOW = new Date('2026-12-12T10:00:00Z');

describe('TOTP codes', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('matches the RFC 6238 vector at %d seconds', (seconds, code) => {
    expect(codeOfStep(RFC_SECRET, stepAt(new Date(seconds * 1000)))).toBe(code);
  });

  it('writes the secret in base32 (RFC 4648)', () => {
    expect(toBase32(RFC_SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(toBase32(Buffer.from('foob'))).toBe('MZXW6YQ');
  });

  it('generates a different 160-bit secret each time', () => {
    const secret = generateSecret();

    expect(secret).toHaveLength(20);
    expect(secret.equals(generateSecret())).toBe(false);
  });

  it('builds the URI of the QR code with the issuer and the account', () => {
    expect(toOtpauthUri(RFC_SECRET, 'ana@ual.es')).toBe(
      'otpauth://totp/Carpooling%20UAL:ana%40ual.es' +
        '?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Carpooling%20UAL',
    );
  });

  describe('findMatchingStep', () => {
    const current = stepAt(NOW);

    function find(
      code: string,
      lastUsedStep: number | null = null,
    ): number | null {
      return findMatchingStep({
        secret: RFC_SECRET,
        code,
        now: NOW,
        lastUsedStep,
      });
    }

    it.each([-1, 0, 1])('accepts the code of the step %d', (drift) => {
      const step = current + drift;

      expect(find(codeOfStep(RFC_SECRET, step))).toBe(step);
    });

    it.each([-2, 2])('rejects the code of the step %d', (drift) => {
      expect(find(codeOfStep(RFC_SECRET, current + drift))).toBeNull();
    });

    it('rejects a code that has already been used, and the ones before', () => {
      expect(find(codeOfStep(RFC_SECRET, current), current)).toBeNull();
      expect(find(codeOfStep(RFC_SECRET, current - 1), current)).toBeNull();
      expect(find(codeOfStep(RFC_SECRET, current + 1), current)).toBe(
        current + 1,
      );
    });

    it.each(['', '12345', '1234567', 'abcdef'])(
      'rejects the malformed code "%s"',
      (code) => {
        expect(find(code)).toBeNull();
      },
    );
  });
});
