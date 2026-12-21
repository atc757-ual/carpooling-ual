import { VIEWPORTS } from '../support/e2e';

const EMAIL = 'mario.perez@ual.es';

function accessToken(profiles: string[], activeMode: string | null) {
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
      email: EMAIL,
      phone: '+34612345678',
      profiles,
      activeMode,
    },
  };
}

// Se entra como en la app, por el login, con esos perfiles y el modo guardado
// en el servidor
function logIn(profiles: string[], activeMode: string | null = null): void {
  cy.intercept('POST', '/api/auth/login', accessToken(profiles, activeMode));
  cy.visit('/auth/login');
  cy.get('app-login ion-input[formControlName="email"] input').type(EMAIL);
  cy.get('app-login ion-input[formControlName="password"] input').type('secreta123');
  cy.contains('ion-button', 'Entrar').click();
  cy.location('pathname').should('eq', '/tabs/live');
}

for (const viewport of VIEWPORTS) {
  const isDesktop = viewport.name === 'desktop';
  // Los destinos: el menú superior en escritorio y la barra de abajo en el móvil
  const DESTINATION = isDesktop ? 'app-tabs .top-nav__link' : 'app-tabs ion-tab-button';

  function destinationLabels(expected: string[]): void {
    cy.get(DESTINATION).should(($items) => {
      const labels = [...$items].map((item) => item.textContent?.trim() ?? '');
      expect(labels).to.deep.equal(expected);
    });
  }

  // Un botón de la cabecera. Mientras dura la animación de Ionic queda una copia
  // del menú en la pantalla que sale (tabs-chrome.ts): se espera a que se quite
  function headerButton(name: string): Cypress.Chainable<JQuery<HTMLElement>> {
    return cy.get(`app-tabs .${name}`).filter(':visible').should('have.length', 1);
  }

  // Mi perfil está en la cabecera
  function goTo(label: string): void {
    if (label === 'Mi perfil') {
      headerButton('profile-button').click();
      return;
    }
    cy.contains(DESTINATION, label).click();
  }

  describe(`Tabs (${viewport.name})`, () => {
    beforeEach(() => {
      cy.viewport(viewport.width, viewport.height);
      cy.intercept('GET', '/api/users/me/notifications*', []);
      cy.intercept('GET', '/api/users/me/conversations*', []);
    });

    it('shows the five fixed destinations and opens Inicio by default', () => {
      cy.intercept('GET', '/api/users/me/trip-entries*', { items: [], total: 0 });
      logIn(['passenger']);

      cy.location('pathname').should('eq', '/tabs/live');
      // En medio, Inicio (sin viajes; con uno, la hora o «En curso»)
      destinationLabels(
        isDesktop
          ? ['Buscar', 'Publicar', 'Inicio', 'Tus viajes', 'Mensajes']
          : ['Buscar', 'Publicar', 'Tus viajes', 'Mensajes'],
      );
    });

    it('invites to search or publish without trips and leads to publishing one', () => {
      cy.intercept('GET', '/api/users/me/trip-entries*', { items: [], total: 0 });
      logIn(['passenger']);

      cy.get('app-tabs .live-tab').filter(':visible').should('contain', 'Inicio');
      cy.contains('app-live-tab', 'Aún no tienes viajes').should('be.visible');
      cy.contains('app-live-tab ion-button', 'Publicar un viaje').click();

      cy.location('pathname').should('eq', '/tabs/publish');
    });

    it('opens Inicio whatever side was last used', () => {
      logIn(['passenger', 'driver'], 'driver');

      cy.location('pathname').should('eq', '/tabs/live');
    });

    it('remembers the side when going to Publicar', () => {
      cy.intercept('PUT', '/api/users/me/active-mode', { activeMode: 'driver' }).as('mode');
      cy.intercept('GET', '/api/users/me/driver-status', { isReady: false });
      cy.intercept('GET', '/api/vehicles*', []);
      logIn(['passenger', 'driver'], 'passenger');

      goTo('Publicar');

      cy.wait('@mode').its('request.body').should('deep.equal', { mode: 'driver' });
    });

    it('lets a passenger without a car start publishing (the car comes in step 2)', () => {
      logIn(['passenger']);

      goTo('Publicar');

      cy.get('app-publish-trip [aria-current="step"]').should('contain', 'Trayecto');
    });

    it('opens Notifications with the bell', () => {
      logIn(['passenger']);

      headerButton('bell-button').click();

      cy.location('pathname').should('eq', '/tabs/notifications');
      cy.contains('app-notifications', 'Aún no tienes notificaciones').should('be.visible');
    });

    it('shows Mensajes, still without conversations', () => {
      logIn(['passenger']);

      goTo('Mensajes');

      cy.contains('app-messages', 'Aún no tienes conversaciones').should('be.visible');
    });

    if (!isDesktop) {
      it('logs out from Mi perfil after confirming it', () => {
        cy.intercept('POST', '/api/auth/logout', { statusCode: 204 }).as('logout');
        logIn(['passenger']);

        goTo('Mi perfil');
        cy.get('.profile__logout').filter(':visible').click();
        cy.contains('app-confirm-modal ion-button', 'Cerrar sesión').click();

        cy.wait('@logout');
        cy.location('pathname').should('eq', '/auth/welcome');
      });
    }

    if (isDesktop) {
      it('logs out from the header after confirming it, and only there', () => {
        cy.intercept('POST', '/api/auth/logout', { statusCode: 204 }).as('logout');
        logIn(['passenger']);

        // En escritorio no se repite en Mi perfil
        goTo('Mi perfil');
        cy.get('.profile__logout').should('not.be.visible');
        headerButton('logout-button').click();
        cy.contains('app-confirm-modal ion-button', 'Cerrar sesión').click();

        cy.wait('@logout');
        cy.location('pathname').should('eq', '/auth/welcome');
      });

      it('has the top menu with the greeting and the strip below', () => {
        cy.intercept('GET', '/api/users/me/trip-entries*', { items: [], total: 0 });
        logIn(['passenger']);

        // El logotipo y el saludo se turnan, como en el móvil
        cy.get('app-tabs .top-nav app-brand-greeting').should('be.visible');
        cy.contains('app-tabs .top-nav app-brand-greeting', '¡Hola, Mario!').should('exist');
        cy.contains('app-tabs .top-nav .bell-button', 'Notificaciones').should('be.visible');
        cy.contains('app-tabs .top-nav .profile-button', 'Mi perfil').should('be.visible');
        cy.contains('app-tabs .top-nav .logout-button', 'Salir').should('be.visible');
        // Se entra por Inicio: marcado el destino del centro
        cy.contains('app-tabs .top-nav .live-tab', 'Inicio').should(
          'have.attr',
          'aria-current',
          'page',
        );
        cy.contains('Aún no tienes viajes').should('be.visible');
        cy.get('app-tabs ion-tab-bar').should('not.be.visible');
      });

      // Como se ven: la fila de arriba y, debajo, los destinos (WCAG 2.4.3)
      it('goes with the Tab key through the header actions before the destinations', () => {
        cy.intercept('GET', '/api/users/me/trip-entries*', { items: [], total: 0 });
        logIn(['passenger']);
        headerButton('logout-button');

        cy.get('app-tabs .top-nav__skip').focus();
        for (const button of ['help', 'profile', 'bell', 'logout']) {
          cy.press(Cypress.Keyboard.Keys.TAB);
          // El foco está dentro de ion-button (shadow DOM): se mira el botón
          cy.document().should((doc) => {
            expect(doc.activeElement?.classList.contains(`${button}-button`), button).to.equal(
              true,
            );
          });
        }
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.focused().should('contain.text', 'Buscar');
      });

      it('skips the menu with «Saltar al contenido»', () => {
        cy.intercept('GET', '/api/users/me/trip-entries*', { items: [], total: 0 });
        logIn(['passenger']);
        headerButton('logout-button');

        cy.get('app-tabs .top-nav__skip').focus();
        cy.press(Cypress.Keyboard.Keys.SPACE);

        cy.focused().should('match', 'h1').and('contain.text', 'Aún no tienes viajes');
      });
    } else {
      it('has the header with the logo and the greeting, and the tabs at the bottom', () => {
        cy.intercept('GET', '/api/users/me/trip-entries*', { items: [], total: 0 });
        logIn(['passenger']);

        // El logotipo y el saludo se turnan: los dos están en la cabecera
        cy.get('app-tabs .app-header app-brand-greeting').should('be.visible');
        cy.contains('app-tabs .app-header app-brand-greeting', '¡Hola, Mario!').should('exist');
        cy.get('app-tabs .app-header .bell-button').should('be.visible');
        cy.get('app-tabs .app-header .profile-button').should('be.visible');
        cy.get('app-tabs .app-header .logout-button').should('not.exist');
        cy.get('app-tabs .app-header .back-button').should('not.exist');
        // Se entra por Inicio: marcada la pestaña del centro
        cy.get('app-tabs .live-tab--bar').should('have.attr', 'aria-selected', 'true');
      });
    }

    it('sends a guest opening the app to the welcome screen', () => {
      cy.visit('/');

      cy.location('pathname').should('eq', '/auth/welcome');
    });
  });
}
