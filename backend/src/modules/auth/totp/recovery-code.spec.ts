import {
  generateRecoveryCodes,
  normalizeRecoveryCode,
  RECOVERY_CODE_PATTERN,
} from './recovery-code';

describe('Recovery codes', () => {
  it('generates 8 different codes like ABCDE-FGHIJ', () => {
    const codes = generateRecoveryCodes();

    expect(new Set(codes).size).toBe(8);
    codes.forEach((code) => expect(code).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/));
  });

  it.each(['ABCDE-FGHIJ', 'abcde-fghij', 'ABCDEFGHIJ', ' abcde fghij '])(
    'accepts "%s" and reads it the same way',
    (code) => {
      expect(code).toMatch(RECOVERY_CODE_PATTERN);
      expect(normalizeRecoveryCode(code)).toBe('ABCDEFGHIJ');
    },
  );

  it.each(['ABCDE', 'ABCDE-FGHI1', 'ABCDE--FGHIJ'])('rejects "%s"', (code) => {
    expect(code).not.toMatch(RECOVERY_CODE_PATTERN);
  });
});
