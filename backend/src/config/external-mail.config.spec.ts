import { parseExternalMailConfig } from './external-mail.config';

describe('parseExternalMailConfig', () => {
  const GMAIL = {
    EXTERNAL_SMTP_HOST: 'smtp.gmail.com',
    EXTERNAL_SMTP_USER: 'ana@gmail.com',
    EXTERNAL_SMTP_PASSWORD: 'test-only-password',
    EXTERNAL_MAIL_FROM: 'Carpooling UAL <ana@gmail.com>',
  };

  it('has no external server without EXTERNAL_SMTP_HOST', () => {
    expect(parseExternalMailConfig({})).toBeNull();
    expect(parseExternalMailConfig({ EXTERNAL_SMTP_HOST: ' ' })).toBeNull();
  });

  it('reads Gmail with STARTTLS by default', () => {
    expect(parseExternalMailConfig(GMAIL)).toEqual({
      smtp: {
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        auth: { user: 'ana@gmail.com', pass: 'test-only-password' },
      },
      from: 'Carpooling UAL <ana@gmail.com>',
    });
  });

  it('reads the port and the encryption', () => {
    expect(
      parseExternalMailConfig({
        ...GMAIL,
        EXTERNAL_SMTP_PORT: '465',
        EXTERNAL_SMTP_SECURE: 'true',
      })?.smtp,
    ).toEqual(expect.objectContaining({ port: 465, secure: true }));
  });

  it('requires the sender', () => {
    expect(() =>
      parseExternalMailConfig({ ...GMAIL, EXTERNAL_MAIL_FROM: '' }),
    ).toThrow('EXTERNAL_MAIL_FROM is required with EXTERNAL_SMTP_HOST');
  });

  it('names the external variables in its errors', () => {
    expect(() =>
      parseExternalMailConfig({ ...GMAIL, EXTERNAL_SMTP_PORT: 'abc' }),
    ).toThrow('Invalid EXTERNAL_SMTP_PORT "abc"');
    expect(() =>
      parseExternalMailConfig({ ...GMAIL, EXTERNAL_SMTP_PASSWORD: '' }),
    ).toThrow(
      'EXTERNAL_SMTP_USER and EXTERNAL_SMTP_PASSWORD must be set together',
    );
  });
});
