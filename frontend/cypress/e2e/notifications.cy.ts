import { VIEWPORTS } from '../support/e2e';

const EMAIL = 'lucia.cortes@ual.es';

function accessToken() {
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
      firstName: 'Lucía',
      lastName: 'Cortés',
      email: EMAIL,
      phone: '+34612345678',
      profiles: ['driver'],
    },
  };
}

// Un viaje publicado mañana a las 07:40
function trip() {
  const departure = new Date();
  departure.setDate(departure.getDate() + 1);
  departure.setHours(7, 40, 0, 0);
  return {
    '@type': 'Trip',
    id: 't1',
    href: '/api/trips/t1',
    departureAt: departure.toISOString(),
    offeredSeats: 3,
    availableSeats: 3,
    maxDetourMin: 10,
    pickupMode: 'on_route',
    maxDetourM: 500,
    stops: [],
    status: 'published',
    code: 'VJ-0001',
    originName: 'Roquetas de Mar',
    destinationName: 'Campus UAL · Parking P1 (Sur)',
    driver: { id: 'user-1', name: 'Lucía Cortés' },
  };
}

// Un pasajero ha pedido plaza hace 5 minutos y aún no se ha leído
const NOTIFICATION = {
  '@type': 'Notification',
  id: 'n1',
  type: 'request_received',
  trip: { id: 't1', href: '/api/trips/t1' },
  request: { id: 'r1', href: '/api/requests/r1' },
  incident: null,
  isRead: false,
  readAt: null,
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
};

for (const viewport of VIEWPORTS) {
  describe(`Notifications (${viewport.name})`, () => {
    beforeEach(() => {
      cy.viewport(viewport.width, viewport.height);
      cy.intercept('GET', '/api/users/me/notifications*', [NOTIFICATION]);
      // El recuento de sin leer (se pide con isRead=false)
      cy.intercept(
        { method: 'GET', pathname: '/api/users/me/notifications', query: { isRead: 'false' } },
        { headers: { 'X-Total-Count': '1' }, body: [NOTIFICATION] },
      );
      cy.intercept('GET', '/api/trips/t1', trip());
      cy.intercept('GET', '/api/users/me/trips*', []);
      cy.intercept('POST', '/api/auth/login', accessToken());
      cy.visit('/auth/login');
      cy.get('app-login ion-input[formControlName="email"] input').type(EMAIL);
      cy.get('app-login ion-input[formControlName="password"] input').type('secreta123');
      cy.contains('ion-button', 'Entrar').click();
      cy.location('pathname').should('be.oneOf', ['/tabs/search', '/tabs/publish']);
    });

    // El total va en el nombre accesible; a la vista, solo un punto.
    // Ionic mueve el aria-label al elemento nativo del shadow DOM (un enlace, por el
    // routerLink) y vacía el del host
    it('counts the unread ones on the bell', () => {
      cy.get('app-tabs .bell-button').filter(':visible').as('bell');
      cy.get('@bell')
        .find('.button-native', { includeShadowDom: true })
        .should('have.attr', 'aria-label', 'Notificaciones, 1 sin leer');
      cy.get('@bell').find('.bell-button__badge').should('exist');
    });

    it('opens one: marks it as read and goes to the driver trip', () => {
      cy.intercept('POST', '/api/notifications/n1/read', { ...NOTIFICATION, isRead: true }).as(
        'read',
      );
      cy.get('app-tabs .bell-button').filter(':visible').click();

      cy.contains('app-notifications .notification--unread', 'Te han pedido plaza').should(
        'be.visible',
      );
      // «Mañana» o, si la prueba cruza la medianoche, «Hoy»
      cy.contains('app-notifications', /(Mañana|Hoy) · 07:40/);
      cy.contains('app-notifications .notification__route', 'Hacia Campus UAL');
      cy.get('app-notifications').should('not.contain', 'Roquetas de Mar');
      cy.contains('app-notifications', 'hace 5 min');

      cy.contains('app-notifications .notification', 'Te han pedido plaza').click();

      cy.wait('@read');
      cy.location('pathname').should('eq', '/tabs/trips/published/t1');
    });

    it('filters notifications by category through the API', () => {
      cy.intercept(
        {
          method: 'GET',
          pathname: '/api/users/me/notifications',
          query: { category: 'travel' },
        },
        [NOTIFICATION],
      ).as('travelNotifications');
      cy.get('app-tabs .bell-button').filter(':visible').click();

      cy.get('[aria-label="Viajes"], .notifications__sidebar-item--travel')
        .filter(':visible')
        .click();

      cy.wait('@travelNotifications')
        .its('request.query')
        .should('include', { category: 'travel' });
    });
  });
}
