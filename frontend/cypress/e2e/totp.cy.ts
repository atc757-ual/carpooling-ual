import { VIEWPORTS } from '../support/e2e';

const CODES = ['K7QMA-3XZPB', 'R2VNT-6HJLC'];

function session(profiles: string[], isTotpSetupRequired: boolean) {
  return {
    '@type': 'AccessToken',
    accessToken: 'access-1',
    tokenType: 'Bearer',
    expiresIn: 900,
    refreshToken: 'refresh-1',
    refreshTokenExpiresAt: '2026-12-31T00:00:00.000Z',
    isTotpSetupRequired,
    user: {
      '@type': 'User',
      id: 'user-1',
      href: '/api/users/user-1',
      firstName: 'Ana',
      lastName: 'García',
      email: 'ana@ual.es',
      profiles,
    },
  };
}

function login(): void {
  cy.visit('/auth/login');
  cy.get('ion-input[formControlName="email"] input').type('ana@ual.es');
  cy.get('ion-input[formControlName="password"] input').type('secreta123');
  cy.contains('ion-button', 'Entrar').click();
}

for (const viewport of VIEWPORTS) {
  describe(`Two-factor authentication (${viewport.name})`, () => {
    beforeEach(() => {
      cy.viewport(viewport.width, viewport.height);
      cy.intercept('GET', '/api/admin/**', []);
    });

    it('makes an administrator set it up before the panel', () => {
      cy.intercept('POST', '/api/auth/login', session(['admin'], true));
      cy.intercept('POST', '/api/auth/refresh', session(['admin'], false));
      cy.intercept('POST', '/api/users/me/totp/email-code', { statusCode: 202 }).as('emailCode');
      cy.intercept('POST', '/api/users/me/totp', {
        '@type': 'TotpEnrollment',
        secret: 'JBSWY3DPEHPK3PXP',
        otpauthUri: 'otpauth://totp/Carpooling%20UAL:ana?secret=JBSWY3DPEHPK3PXP',
      }).as('start');
      cy.intercept('POST', '/api/users/me/totp/confirm', {
        '@type': 'TotpRecoveryCodes',
        recoveryCodes: CODES,
      }).as('confirm');

      login();

      cy.location('pathname').should('eq', '/protect-account');
      cy.contains('h1', 'Protege tu cuenta');
      cy.wait('@emailCode');
      cy.contains('ion-button', 'Reenviar código en');
      cy.get('app-code-input input').first().type('654321');
      cy.wait('@start').its('request.body').should('deep.equal', { emailCode: '654321' });
      cy.get('app-qr-code svg').should('be.visible');
      cy.get('app-code-input input').first().type('123456');
      cy.wait('@confirm')
        .its('request.body')
        .should('deep.equal', { code: '123456', refreshToken: 'refresh-1' });
      cy.contains('code', CODES[0]).should('be.visible');

      cy.contains('ion-button', 'Ya los he guardado').click();
      cy.location('pathname').should('eq', '/admin/trips');
    });

    it('asks an administrator for the code at login', () => {
      cy.intercept('POST', '/api/auth/login', {
        '@type': 'TotpChallenge',
        challengeToken: 'challenge-1',
        expiresIn: 300,
      });
      cy.intercept('POST', '/api/auth/login/totp', session(['admin'], false)).as('code');

      login();
      cy.contains('h1', 'Código de tu app autenticadora');
      cy.contains('ion-button', 'Usar un código de recuperación').click();
      cy.contains('Pide al administrador principal').should('be.visible');
      cy.contains('ion-button', 'Usar mi app autenticadora').click();
      cy.get('app-code-input input').first().type('123456');

      cy.wait('@code')
        .its('request.body')
        .should('deep.equal', { challengeToken: 'challenge-1', code: '123456' });
      cy.location('pathname').should('eq', '/admin/trips');
    });

    it('does not ask a passenger for anything, nor lets them set it up', () => {
      cy.intercept('POST', '/api/auth/login', session(['passenger'], false));
      cy.intercept('POST', '/api/auth/refresh', session(['passenger'], false));

      login();
      cy.location('pathname').should('eq', '/tabs/search');

      cy.visit('/protect-account');
      cy.location('pathname').should('eq', '/tabs/profile');
    });
  });
}
