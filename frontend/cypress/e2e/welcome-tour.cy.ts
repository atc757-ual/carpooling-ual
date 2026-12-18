import { VIEWPORTS } from '../support/e2e';

function accessToken(profiles: string[]) {
  return {
    '@type': 'AccessToken',
    accessToken: 'access-1',
    tokenType: 'Bearer',
    expiresIn: 900,
    refreshToken: 'refresh-1',
    refreshTokenExpiresAt: '2026-11-01T00:00:00.000Z',
    user: {
      '@type': 'User',
      id: 'user-1',
      href: '/api/users/user-1',
      firstName: 'Mario',
      lastName: 'Pérez',
      email: 'mario.perez@ual.es',
      profiles,
    },
  };
}

// Se entra por el login; isFirstTime: sin haber visto el recorrido en este
// dispositivo (el soporte de los tests lo da por visto)
function logIn(isFirstTime: boolean): void {
  cy.intercept('POST', '/api/auth/login', accessToken(['passenger']));
  // Solo en la primera carga: al recargar, ya cuenta como visto
  let isPending = isFirstTime;
  cy.on('window:before:load', (win) => {
    if (isPending) {
      isPending = false;
      win.localStorage.removeItem('CapacitorStorage.tour.shown');
    }
  });
  cy.visit('/auth/login');
  cy.get('app-login ion-input[formControlName="email"] input').type('mario.perez@ual.es');
  cy.get('app-login ion-input[formControlName="password"] input').type('secreta123');
  cy.contains('ion-button', 'Entrar').click();
  cy.location('pathname').should('eq', '/tabs/live');
}

const TOUR = 'app-welcome-tour-modal';

for (const viewport of VIEWPORTS) {
  describe(`Welcome tour (${viewport.name})`, () => {
    beforeEach(() => {
      cy.viewport(viewport.width, viewport.height);
      cy.intercept('GET', '/api/users/me/notifications*', []);
      cy.intercept('GET', '/api/users/me/conversations*', []);
      cy.intercept('GET', '/api/users/me/trip-entries*', []);
    });

    it('shows the tour the first time, step by step, and not again', () => {
      logIn(true);

      cy.contains(`${TOUR} h2`, 'Viajar al campus, a un toque').should('be.visible');
      cy.contains(`${TOUR} .tour__top`, 'Paso 1 de 4');
      cy.get(`${TOUR} .tour__item`).should('have.length', 3);
      cy.contains(`${TOUR} ion-button`, 'Siguiente').click();

      // Inicio, con sus tres estados
      cy.contains(`${TOUR} h2`, 'Inicio cambia con tu viaje').should('have.focus');
      cy.get(`${TOUR} .tour__state`).should('have.length', 3);
      cy.contains(`${TOUR} ion-button`, 'Atrás').click();
      cy.contains(`${TOUR} h2`, 'Viajar al campus, a un toque');
      cy.contains(`${TOUR} ion-button`, 'Siguiente').click();
      cy.contains(`${TOUR} ion-button`, 'Siguiente').click();
      cy.contains(`${TOUR} h2`, 'Siempre al tanto');
      cy.contains(`${TOUR} ion-button`, 'Siguiente').click();

      cy.contains(`${TOUR} h2`, 'Tu cuenta y la ayuda');
      cy.get(`${TOUR} .tour__skip`).should('be.visible');
      cy.contains(`${TOUR} ion-button`, 'Entendido').click();
      cy.get(TOUR).should('not.exist');

      // Ya visto en este dispositivo: al volver a entrar no sale
      cy.intercept('POST', '/api/auth/refresh', accessToken(['passenger']));
      cy.reload();
      cy.location('pathname').should('eq', '/tabs/live');
      cy.get('app-tabs .help-button').filter(':visible').should('exist');
      cy.get(TOUR).should('not.exist');
    });

    it('closes with Skip and opens again from Help', () => {
      cy.intercept('GET', '/api/faq-topics?*', []);
      cy.intercept('GET', '/api/faqs?*', []);
      cy.intercept('GET', '/api/users/me/incidents*', []);
      logIn(true);

      cy.contains(`${TOUR} ion-button`, 'Omitir').click();
      cy.get(TOUR).should('not.exist');

      cy.get('app-tabs .help-button').filter(':visible').click();
      cy.location('pathname').should('eq', '/tabs/profile/help');
      cy.contains('app-help-tour-card ion-button', 'Ver el recorrido').click();
      cy.contains(`${TOUR} h2`, 'Viajar al campus, a un toque').should('be.visible');
    });
  });
}
