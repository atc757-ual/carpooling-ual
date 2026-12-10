// Sugerencias del gemelo en el panel: aceptar una que cambia la app real pide
// confirmación. La API se sustituye con cy.intercept

const PENDING = {
  '@type': 'TwinSuggestion',
  id: '7d3f2c1a-0000-4000-8000-000000000001',
  rule: 'delay_threshold',
  target: 'platform',
  settingName: 'delayThresholdMin',
  currentValue: 5,
  proposedValue: 7,
  evidence: {
    days: ['2026-12-09'],
    figures: { alerts: 48, stayed: 33 },
    text: 'El 69 % de los avisados subió igual. Sale de la simulación diaria (sintética).',
  },
  status: 'pending',
  decidedBy: null,
  decidedAt: null,
  createdAt: '2026-12-10T08:00:00.000Z',
};

describe('Admin twin suggestions', () => {
  beforeEach(() => {
    cy.viewport(1280, 800);
    cy.intercept('GET', '/api/incidents?status=open*', { body: [] });
    cy.intercept('GET', '/api/admin/twin-suggestions?*', { body: [PENDING] }).as('list');
    cy.intercept('POST', '/api/auth/refresh', {
      '@type': 'AccessToken',
      accessToken: 'access-1',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'refresh-1',
      refreshTokenExpiresAt: '2026-12-31T00:00:00.000Z',
      user: { id: 'admin-1', email: 'admin@ual.es', profiles: ['admin'] },
    });
    cy.visit('/admin/digital-twin/suggestions', {
      onBeforeLoad(win) {
        win.localStorage.setItem('CapacitorStorage.auth.refresh-token', 'refresh-1');
      },
    });
  });

  it('accepts a change of the real app after confirming it', () => {
    cy.intercept('POST', `/api/admin/twin-suggestions/${PENDING.id}/accept`, {
      ...PENDING,
      status: 'accepted',
    }).as('accept');

    cy.contains('.section-tabs__link', 'Sugerencias').should('have.attr', 'aria-current', 'page');
    cy.contains('.suggestions__card', '5 min → 7 min').should('contain', 'Cambia la app real');
    cy.contains('.suggestions__card ion-button', 'Aceptar').click();
    cy.get('ion-modal.confirm-dialog')
      .should('contain', '¿Cambiar el ajuste de la app?')
      .contains('ion-button', 'Aceptar el cambio')
      .click();
    cy.wait('@accept').its('response.statusCode').should('eq', 200);
  });
});
