import { buildTotpResetMail } from './totp-reset-mail';

const ANA = { to: 'ana@ual.es', name: 'Ana', language: 'es' } as const;

describe('buildTotpResetMail', () => {
  it('says what happened, what to do next and what to do if unexpected', () => {
    const mail = buildTotpResetMail(ANA);

    expect(mail.to).toBe('ana@ual.es');
    expect(mail.subject).toBe(
      'Se ha restablecido tu doble factor de Carpooling UAL',
    );
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain('entra con tu contraseña y actívalo otra vez');
      expect(body).toContain('Si no lo has pedido, cambia tu contraseña');
    }
  });

  it('writes in the language of the administrator', () => {
    expect(buildTotpResetMail({ ...ANA, language: 'en' }).text).toContain(
      'sign in with your password and turn it on again',
    );
  });

  it('escapes the name in the HTML', () => {
    expect(buildTotpResetMail({ ...ANA, name: '<b>Ana</b>' }).html).toContain(
      '&lt;b&gt;Ana&lt;/b&gt;',
    );
  });
});
