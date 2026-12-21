// Simulación día a día del panel (sintética): la serie, la pantalla de un día
// y borrar el historial. La API se sustituye con cy.intercept

const DAY = {
  href: '/api/admin/daily-simulation/days/2026-12-09',
  date: '2026-12-09',
  seed: 20261209,
  dayType: 'teaching',
  status: 'ok',
  attendance: { value: 1, source: null, isAssumption: true },
  note: null,
  calendarVersion: 'test',
  scenarioCode: 'S1',
  settings: { delayThresholdMin: 5, maxSeatsPerRequest: 1 },
  weather: { precipitationMm: 3.2, maxTempC: 18, isRainy: true },
  summary: {
    vehiclesUsed: 2334,
    baselineVehiclesUsed: 2571,
    vehiclesAvoidedPct: 9.23,
    requestsCoveredPct: 63.14,
    averageOccupancy: 1.66,
    baselineAverageOccupancy: 1.51,
    trips: { finished: 287, expired: 189, cancelled: 0 },
    vehiclesBySlot: [],
  },
  delays: { alerts: 12, searched: 4, left: 3, relocated: 3 },
  unmatchedByReason: { no_seats: 40, out_of_window: 35, no_driver: 25 },
  durationMs: 4200,
  isRerun: false,
};
const HOLIDAY = {
  ...DAY,
  href: '/api/admin/daily-simulation/days/2026-12-08',
  date: '2026-12-08',
  dayType: 'holiday',
  status: 'empty',
  note: 'Inmaculada Concepción',
  weather: null,
  summary: null,
  delays: null,
  unmatchedByReason: null,
};
const TRIP = {
  id: 't1',
  driverAgentId: 'd-1',
  passengerAgentIds: ['p-1', 'p-2'],
  originTown: 'Níjar',
  leg: 'to-campus',
  plannedDepartureMin: 485,
  plannedArrivalMin: 505,
  delayMin: 7,
  detourMin: 4,
  offeredSeats: 3,
  occupiedSeats: 2,
  outcome: 'partial',
};
const TOTAL = (count: number) => ({
  'X-Total-Count': String(count),
  'Access-Control-Expose-Headers': 'X-Total-Count',
});

describe('Admin daily simulation', () => {
  beforeEach(() => {
    cy.viewport(1280, 800);
    cy.intercept('GET', '/api/incidents?status=open*', { body: [], headers: TOTAL(0) });
    cy.intercept('GET', '/api/admin/settings', {
      dailySimulation: true,
      dailySimulationScenario: 'S1',
    });
    cy.intercept('GET', '/api/admin/daily-simulation/days?*', {
      body: [DAY, HOLIDAY],
      headers: TOTAL(2),
    }).as('days');
    cy.intercept('GET', '/api/admin/daily-simulation/days/2026-12-09', DAY);
    cy.intercept('GET', '/api/admin/daily-simulation/days/2026-12-09/trips?*', {
      body: [TRIP],
      headers: TOTAL(1),
    });
    cy.intercept('POST', '/api/auth/refresh', {
      '@type': 'AccessToken',
      accessToken: 'access-1',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'refresh-1',
      refreshTokenExpiresAt: '2026-12-31T00:00:00.000Z',
      user: {
        id: 'admin-1',
        firstName: 'Admin',
        lastName: 'UAL',
        email: 'admin@ual.es',
        profiles: ['admin'],
      },
    });
    cy.visit('/admin/simulation/daily', {
      onBeforeLoad(win) {
        win.localStorage.setItem('CapacitorStorage.auth.refresh-token', 'refresh-1');
      },
    });
  });

  it('shows the synthetic notice, the series and a day with its trips on its own page', () => {
    cy.contains('.notice--warning', 'Actividad sintética: no son datos de uso real');
    cy.contains('.section-tabs__link', 'Día a día').should('have.attr', 'aria-current', 'page');
    cy.get('app-daily-chart svg[role="img"]').should('have.attr', 'aria-label');
    cy.contains('td', 'Festivo (Inmaculada Concepción)');
    // Ionic pasa el aria-label («Ver el 09/12») al botón de dentro: se busca por la fila
    cy.contains('.daily__table tr', '09/12').contains('ion-button', 'Ver').click();
    cy.location('pathname').should('eq', '/admin/simulation/daily/2026-12-09');
    cy.contains('app-daily-day-detail', 'Lluvia, 3,2 mm');
    cy.contains('app-daily-day-detail td', '08:05');
    cy.contains('app-daily-day-detail td', '7 min');
  });

  it('asks before clearing the synthetic history', () => {
    cy.intercept('DELETE', '/api/admin/daily-simulation/days', { statusCode: 204 }).as('clear');
    cy.contains('ion-button', 'Borrar el historial sintético').click();
    cy.get('ion-modal.confirm-dialog')
      .should('contain', '¿Borrar el historial sintético?')
      .contains('ion-button', 'Borrar el historial')
      .click();
    cy.wait('@clear').its('response.statusCode').should('eq', 204);
    // Tras borrar, vuelve a pedir los días
    cy.wait('@days').its('request.url').should('contain', 'offset=0');
  });
});
