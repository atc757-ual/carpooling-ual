import { VIEWPORTS } from '../support/e2e';

// Sesión recuperada al abrir la app: el token de renovación guardado
// (Preferences en la web) y la renovación que devuelve el usuario
function accessToken(profiles: string[], isPrincipalAdmin = false) {
  return {
    '@type': 'AccessToken',
    accessToken: 'access-1',
    tokenType: 'Bearer',
    expiresIn: 900,
    refreshToken: 'refresh-1',
    refreshTokenExpiresAt: '2026-12-01T00:00:00.000Z',
    user: {
      '@type': 'User',
      id: 'admin-1',
      href: '/api/users/admin-1',
      firstName: 'Admin',
      lastName: 'UAL',
      email: 'admin@ual.es',
      profiles,
      isPrincipalAdmin,
    },
  };
}

// Una fila de GET /api/admin/users
const USER_ROW = {
  '@type': 'AdminUserRow',
  id: '0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90',
  href: '/api/users/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90',
  name: 'Lucía Cortés',
  email: 'lcc123@inlumine.ual.es',
  profiles: [
    { profile: 'driver', isActive: true },
    { profile: 'passenger', isActive: true },
  ],
  isPrincipalAdmin: false,
  statuses: ['open_incidents'],
  tripCount: 42,
  openIncidents: 2,
  suspensions: null,
  createdAt: '2026-10-01T10:00:00.000Z',
};

// GET /api/admin/users/{id} de esa fila
const USER_DETAIL = {
  ...USER_ROW,
  '@type': 'AdminUserDetail',
  phone: '+34600123456',
  isPhoneVerified: true,
  avatarKey: null,
  ratings: { driver: { average: 4.5, count: 4 }, passenger: null },
  vehicles: [],
  trips: [],
  requests: [],
  incidents: [],
  lateCancellations: [],
  consents: null,
  isTotpEnabled: false,
};

// Una incidencia abierta de GET /api/incidents
const INCIDENT = {
  '@type': 'Incident',
  id: '5c1e8a52-3c1e-4f7a-9d2b-5e8c1a4f7b91',
  href: '/api/incidents/5c1e8a52-3c1e-4f7a-9d2b-5e8c1a4f7b91',
  code: 'INC-0042',
  trip: {
    id: 't1',
    href: '/api/trips/t1',
    code: 'VJ-0001',
    originName: 'Roquetas de Mar',
    destinationName: 'Campus UAL',
    departureAt: '2026-11-02T07:40:00.000Z',
    driver: { id: 'd1', name: 'Javier Pardo' },
  },
  reporter: { id: 'p1', name: 'Lucía Cortés', role: 'passenger' },
  source: 'trip',
  category: 'driver',
  description: 'The driver did not stop at the pickup point',
  reportedAt: '2026-11-02T08:05:00.000Z',
  status: 'open',
  reviewInProgress: null,
  review: null,
};

// Configuración de S1 de GET /api/admin/simulations/scenarios
const SCENARIO_S1 = {
  code: 'S1',
  name: 'Carpooling básico',
  users: 200,
  adoptionRate: 0.3,
  modalSplit: { own_car: 0.3 },
  timeWindowMin: 15,
  parameters: {},
};

function visitWithSession(path: string, profiles: string[], isPrincipalAdmin = false): void {
  cy.intercept('POST', '/api/auth/refresh', accessToken(profiles, isPrincipalAdmin));
  cy.visit(path, {
    onBeforeLoad(win) {
      win.localStorage.setItem('CapacitorStorage.auth.refresh-token', 'refresh-1');
    },
  });
}

for (const viewport of VIEWPORTS) {
  describe(`Admin panel (${viewport.name})`, () => {
    const adminNavSelector =
      viewport.name === 'mobile'
        ? '.admin-mobile-nav .admin-nav__link'
        : '.admin-desktop-header .admin-nav__link';

    function openAdminSection(label: string) {
      if (viewport.name === 'mobile') {
        cy.get('.admin-mobile-header__menu-button').click();
      }
      return cy.contains(adminNavSelector, label).click();
    }

    beforeEach(() => {
      cy.viewport(viewport.width, viewport.height);
      cy.intercept('GET', '/api/incidents?status=open*', {
        body: [],
        headers: { 'X-Total-Count': '2', 'Access-Control-Expose-Headers': 'X-Total-Count' },
      });
    });

    it('opens the trips, with the five sections and the open incidents', () => {
      visitWithSession('/admin', ['admin']);

      cy.location('pathname').should('eq', '/admin/trips');
      if (viewport.name === 'mobile') {
        cy.get('.admin-mobile-header .admin-header__brand').should('have.text', 'Carpooling UAL');
        cy.get('.admin-mobile-header__menu-button').click();
        cy.get('.admin-mobile-menu').should('not.contain', 'Carpooling UAL');
        cy.get('.admin-mobile-menu__email').should('contain', 'admin@ual.es');
        cy.get('.admin-mobile-header').then(($header) => {
          const headerBottom = $header[0].getBoundingClientRect().bottom;
          cy.get('.admin-mobile-menu-layer').should(($menu) => {
            expect($menu[0].getBoundingClientRect().top).to.equal(headerBottom);
          });
        });
      } else {
        cy.contains('.admin-desktop-header .admin-header__brand', 'Carpooling UAL · Admin');
        cy.contains('.admin-header__email', 'admin@ual.es');
        cy.get('.admin-header__logout').should('contain', 'Cerrar sesión');
        cy.get('.admin-desktop-header').should(($header) => {
          const rows = getComputedStyle($header[0]).gridTemplateRows.split(' ');
          expect(rows[0]).to.equal('76px');
          expect(getComputedStyle($header[0].querySelector('.admin-nav')!).justifyContent).to.equal(
            'center',
          );
        });
      }
      cy.get(adminNavSelector).should('have.length', 5);
      cy.contains(adminNavSelector, 'Viajes').should('have.attr', 'aria-current', 'page');
      cy.contains(adminNavSelector, 'Incidencias').find('.admin-nav__badge').should('contain', '2');
      if (viewport.name === 'mobile') {
        cy.get('.admin-mobile-header__menu-button').click();
      }
      cy.contains('h1', 'Viajes');
    });

    it('opens the simulation inside Gemelo digital, with its tabs', () => {
      visitWithSession('/admin/simulation', ['admin']);

      cy.contains('h1', 'Simulación de escenarios');
      cy.get('.section-tabs__link').should('have.length', 6);
      cy.contains('.section-tabs__link', 'Simulación').should('have.attr', 'aria-current', 'page');
    });

    it('moves between sections and manages a catalog', () => {
      cy.intercept('GET', '/api/admin/catalogs/vehicle-brands?*', [
        { key: 'seat', name: 'SEAT', isActive: true, sortOrder: 0 },
        { key: 'skoda', name: 'Škoda', isActive: true, sortOrder: 1 },
      ]).as('brands');
      cy.intercept('POST', '/api/admin/catalogs/vehicle-brands/skoda/move', {
        key: 'skoda',
      }).as('move');
      visitWithSession('/admin', ['admin']);

      openAdminSection('Configuración');

      cy.location('pathname').should('eq', '/admin/settings');
      cy.contains('.section-tabs__link', 'Catálogos').click();

      cy.location('pathname').should('eq', '/admin/catalogs');
      cy.contains('.section-tabs__link', 'Catálogos').should('have.attr', 'aria-current', 'page');
      if (viewport.name === 'mobile') {
        cy.get('.admin-mobile-header__menu-button').click();
      }
      cy.contains(adminNavSelector, 'Configuración').should('have.attr', 'aria-current', 'page');
      if (viewport.name === 'mobile') {
        cy.get('.admin-mobile-header__menu-button').click();
      }
      cy.contains('h1', 'Catálogos');
      cy.wait('@brands');
      // Ionic pasa el aria-label al botón interno: el primero de la fila es «Subir»
      cy.contains('.catalogs__row', 'Škoda').find('ion-button').first().click();
      cy.wait('@move').its('request.body').should('deep.equal', { direction: 'up' });
    });

    it('saves a draft of a legal document with its change type and summary', () => {
      cy.intercept('GET', '/api/admin/legal-documents?*', [
        {
          id: 'p1',
          type: 'terms',
          version: '1.0',
          content: '<p>Texto vigente</p>',
          changeType: 'major',
          summary: null,
          contentEn: '<p>Current text</p>',
          summaryEn: null,
          status: 'published',
          publishedAt: '2026-10-30T10:00:00.000Z',
          updatedAt: '2026-10-30T10:00:00.000Z',
        },
      ]).as('versions');
      cy.intercept('PUT', '/api/admin/legal-documents/terms/draft', {
        statusCode: 200,
        body: { id: 'd1', type: 'terms', version: '2.0', status: 'draft' },
      }).as('save');
      visitWithSession('/admin/catalogs?catalog=legal-documents', ['admin']);

      cy.wait('@versions');
      cy.contains('Vigente: versión 1.0');
      cy.contains('.legal-editor__tab', 'Vista previa').click();
      cy.get('.legal-editor__preview .legal').should('contain', 'Texto vigente');
      // En inglés, su traducción
      cy.contains('.legal-editor__tab', 'Inglés').click();
      cy.get('.legal-editor__preview .legal').should('contain', 'Current text');
      cy.contains('.legal-editor__tab', 'Español').click();
      cy.contains('.legal-editor__tab', 'Editar').click();
      cy.contains('.legal-editor__options ion-item', 'Cambio menor').should(
        'contain',
        'Versión 1.1',
      );
      cy.contains('ion-button', 'Publicar').should('have.attr', 'disabled');

      cy.contains('.legal-editor__options ion-item', 'Cambio importante')
        .should('contain', 'Versión 2.0')
        .click();
      cy.get('.legal-editor__change ion-textarea textarea')
        .should('be.visible')
        .type('Nuevas normas.');
      // El texto sigue siendo el vigente: no hay nada nuevo que publicar
      cy.contains('igual al de la versión vigente');
      cy.contains('ion-button', 'Publicar').should('have.attr', 'disabled');
      cy.contains('ion-button', 'Guardar borrador').click();
      cy.wait('@save').its('request.body').should('deep.equal', {
        content: '<p>Texto vigente</p>',
        changeType: 'major',
        summary: 'Nuevas normas.',
        contentEn: '<p>Current text</p>',
        summaryEn: '',
      });
    });

    it('manages the FAQs by topic', () => {
      const faq = {
        id: 'f1',
        topic: 'search',
        sortOrder: 1,
        audience: 'passenger',
        quickContexts: ['search'],
        questionEs: '¿Qué es el margen horario?',
        questionEn: 'What is the time margin?',
        answerEs: 'Cuánto antes o después te viene bien.',
        answerEn: 'How much earlier or later suits you.',
        pointsEs: [],
        pointsEn: [],
        status: 'published',
        updatedAt: '2026-11-15T10:00:00.000Z',
      };
      cy.intercept('GET', '/api/admin/faq-topics', [
        {
          id: 't1',
          key: 'search',
          nameEs: 'Buscar y pedir plaza',
          nameEn: 'Searching',
          icon: 'search-outline',
          sortOrder: 1,
        },
        {
          id: 't2',
          key: 'ratings',
          nameEs: 'Valoraciones',
          nameEn: 'Ratings',
          icon: 'thumbs-up-outline',
          sortOrder: 2,
        },
      ]).as('topics');
      cy.intercept('GET', '/api/admin/faqs?*', [
        faq,
        {
          ...faq,
          id: 'f2',
          sortOrder: 2,
          questionEs: '¿Y el código?',
          questionEn: '',
          status: 'draft',
        },
      ]).as('faqs');
      cy.intercept('POST', '/api/admin/faqs/f1/unpublish', { ...faq, status: 'draft' }).as(
        'unpublish',
      );
      cy.intercept('POST', '/api/admin/faqs', { statusCode: 201, body: { ...faq, id: 'f3' } }).as(
        'create',
      );
      visitWithSession('/admin/catalogs?catalog=faqs', ['admin']);

      cy.wait(['@topics', '@faqs']);
      cy.contains('.faqs-editor__topic', 'Buscar y pedir plaza');
      cy.contains('.faqs-editor__row', '¿Qué es el margen horario?')
        .should('contain', 'Publicada')
        .and('contain', 'Rápida en Buscar');
      cy.contains('.faqs-editor__row', '¿Y el código?')
        .should('contain', 'Borrador')
        .and('contain', 'Falta el inglés');
      cy.contains('Este tema aún no tiene preguntas.');
      cy.contains('.faq-topics__row', 'Valoraciones').should('contain', 'Ratings');

      cy.contains('.faqs-editor__row', '¿Qué es el margen horario?')
        .find('ion-button[title="Pasar a borrador"]')
        .click();
      cy.wait('@unpublish');

      cy.contains('ion-button', 'Añadir pregunta').click();
      cy.get('.faq-modal ion-select').first().click();
      cy.contains('ion-select-popover ion-radio', 'Valoraciones').click();
      // Al cerrarse, el desplegable devuelve el foco al selector
      cy.get('ion-select-popover').should('not.exist');
      cy.get('.faq-modal ion-input input').type('¿Cómo valoro?');
      cy.get('.faq-modal ion-textarea textarea').first().type('Al terminar el viaje.');
      cy.contains('Para publicarla hace falta el inglés');
      cy.contains('.faq-modal ion-button', 'Añadir como borrador').click();
      cy.wait('@create')
        .its('request.body')
        .should('include', { topic: 'ratings', questionEs: '¿Cómo valoro?', questionEn: '' });
    });

    it('lists the trips and filters them by status in the URL', () => {
      cy.intercept('GET', '/api/admin/trips?*', {
        body: [
          {
            id: 't1',
            href: '/api/admin/trips/t1',
            status: 'confirmed',
            departureAt: '2026-11-02T07:30:00.000Z',
            code: 'VJ-0001',
            originName: 'Roquetas de Mar',
            destinationName: 'Campus UAL',
            driver: { id: 'u1', name: 'Javier Pardo' },
            offeredSeats: 3,
            availableSeats: 2,
            requests: { pending: 2, accepted: 1 },
          },
        ],
        headers: { 'X-Total-Count': '1', 'Access-Control-Expose-Headers': 'X-Total-Count' },
      }).as('trips');
      visitWithSession('/admin/trips?status=confirmed', ['admin']);

      cy.wait('@trips').its('request.url').should('include', 'status=confirmed');
      cy.contains('tr', 'Roquetas de Mar → Campus UAL')
        .should('contain', 'Javier Pardo')
        .and('contain', 'Confirmado');
    });

    it('opens a trip with its requests and timeline, and goes back to the list', () => {
      cy.intercept('GET', '/api/admin/trips?*', {
        body: [
          {
            id: 't1',
            href: '/api/admin/trips/t1',
            status: 'confirmed',
            departureAt: '2026-11-02T07:30:00.000Z',
            code: 'VJ-0001',
            originName: 'Roquetas de Mar',
            destinationName: 'Campus UAL',
            driver: { id: 'u1', name: 'Javier Pardo' },
            offeredSeats: 3,
            availableSeats: 2,
            requests: { pending: 0, accepted: 1 },
          },
        ],
        headers: { 'X-Total-Count': '1', 'Access-Control-Expose-Headers': 'X-Total-Count' },
      });
      cy.intercept('GET', '/api/admin/trips/t1', {
        id: 't1',
        href: '/api/admin/trips/t1',
        status: 'confirmed',
        departureAt: '2026-11-02T07:30:00.000Z',
        code: 'VJ-0001',
        originName: 'Roquetas de Mar',
        destinationName: 'Campus UAL',
        driver: { id: 'u1', name: 'Javier Pardo' },
        offeredSeats: 3,
        availableSeats: 2,
        requests: { pending: 0, accepted: 1 },
        seatRequests: [
          {
            id: 'r1',
            href: '/api/requests/r1',
            status: 'accepted',
            passenger: { id: 'u2', name: 'Lucía Cortés' },
            seats: 1,
            isPriority: false,
            pickupName: 'Avenida del Mediterráneo',
            pickupAt: '2026-11-02T07:42:00.000Z',
            requestedAt: '2026-11-01T09:00:00.000Z',
          },
        ],
        timeline: [
          {
            id: 'e1',
            href: '/api/admin/events/e1',
            sequence: 1,
            type: 'trip.published',
            version: 1,
            sourceEntityId: 't1',
            occurredAt: '2026-11-01T08:00:00.000Z',
          },
        ],
      }).as('trip');
      visitWithSession('/admin/trips?status=confirmed', ['admin']);

      cy.contains('a', 'Ver detalle').click();
      cy.wait('@trip');
      cy.get('h1').should('have.attr', 'aria-label', 'Roquetas de Mar → Campus UAL');
      cy.contains('.trip-detail__request', 'Lucía Cortés').should(
        'contain',
        'Recogida: Avenida del Mediterráneo',
      );
      cy.contains('.trip-detail__event', 'Viaje publicado');

      // En el móvil se vuelve desde la cabecera; en escritorio, desde la ruta
      if (viewport.name === 'mobile') {
        cy.get('.admin-mobile-header__title').should('have.text', 'Detalle de viaje');
        cy.get('.admin-mobile-header__menu-button[aria-label="Volver"]').click();
      } else {
        cy.contains('ion-breadcrumb', 'Viajes').click();
      }
      cy.location('pathname').should('eq', '/admin/trips');
      cy.location('search').should('eq', '?status=confirmed');
    });

    it('opens a user and deactivates a profile with a reason', () => {
      cy.intercept('GET', '/api/admin/users?*', {
        body: [USER_ROW],
        headers: { 'X-Total-Count': '1', 'Access-Control-Expose-Headers': 'X-Total-Count' },
      });
      cy.intercept('GET', `/api/admin/users/${USER_ROW.id}`, USER_DETAIL).as('detail');
      cy.intercept('PUT', `/api/users/${USER_ROW.id}/profiles/driver`, {}).as('profile');
      visitWithSession('/admin/users', ['admin']);

      cy.contains('a', 'Ver perfil').click();
      cy.wait('@detail');
      cy.contains('h1', 'Lucía Cortés');
      cy.contains('li', 'Conductor').contains('ion-button', 'Inhabilitar').click();

      cy.get('app-reason-confirm-modal').within(() => {
        cy.contains('¿Inhabilitar el perfil de conductor?');
        cy.contains('ion-button', 'Inhabilitar perfil').should('have.attr', 'disabled');
        cy.get('ion-textarea textarea').type('Several reports on the same week');
        cy.contains('ion-button', 'Inhabilitar perfil').should('not.have.attr', 'disabled');
        cy.contains('ion-button', 'Inhabilitar perfil').click();
      });

      cy.wait('@profile')
        .its('request.body')
        .should('deep.equal', { isActive: false, reason: 'Several reports on the same week' });
      cy.get('ion-toast')
        .shadow()
        .find('.toast-message')
        .should('contain', 'Perfil de conductor inhabilitado.');
    });

    it('lets the principal reset the two-factor authentication of another administrator', () => {
      const url = `/api/admin/users/${USER_ROW.id}`;
      const admin = {
        ...USER_DETAIL,
        profiles: [{ profile: 'admin', isActive: true }],
        isTotpEnabled: true,
      };
      cy.intercept('GET', url, admin);
      cy.intercept('POST', `/api/users/${USER_ROW.id}/totp/reset`, { statusCode: 204 }).as('reset');
      visitWithSession(`/admin/users/${USER_ROW.id}`, ['admin'], true);

      cy.contains('ion-button', 'Restablecer doble factor').click();
      cy.intercept('GET', url, { ...admin, isTotpEnabled: false });
      cy.get('app-reason-confirm-modal').within(() => {
        cy.contains('Confirma antes, en persona o por teléfono');
        cy.get('ion-textarea textarea').type('Lost the phone, checked in person');
        cy.contains('ion-button', 'Restablecer doble factor').should('not.have.attr', 'disabled');
        cy.contains('ion-button', 'Restablecer doble factor').click();
      });

      cy.wait('@reset')
        .its('request.body')
        .should('deep.equal', { reason: 'Lost the phone, checked in person' });
      cy.get('ion-toast')
        .shadow()
        .find('.toast-message')
        .should('contain', 'Doble factor restablecido.');
      cy.contains('ion-button', 'Restablecer doble factor').should('not.exist');
    });

    it('runs a scenario, follows its progress and shows its results', () => {
      const run = {
        id: 'r1',
        href: '/api/admin/simulations/r1',
        scenario: 'S1',
        baselineScenario: 'S0',
        scenarioConfig: { scenario: SCENARIO_S1, baseline: { ...SCENARIO_S1, code: 'S0' } },
        replicas: 3,
        seed: 20261201,
        status: 'running',
        progress: 1,
        requestedBy: 'admin-1',
        snapshotAt: '2026-10-25T08:12:00.000Z',
        requestedAt: '2026-10-25T08:12:00.000Z',
        startedAt: null,
        finishedAt: null,
        errorCode: null,
        criterionMet: null,
      };
      const stat = (mean: number) => ({ mean, sd: 1, ciLow: mean - 1, ciHigh: mean + 1 });
      let runs: object[] = [];
      cy.intercept('GET', '/api/admin/simulations/scenarios', [
        { ...SCENARIO_S1, '@type': 'SimulationScenario', id: 's1', replicas: 3 },
      ]);
      cy.intercept('GET', '/api/admin/simulations?*', (request) =>
        request.reply({
          body: runs,
          headers: {
            'X-Total-Count': String(runs.length),
            'Access-Control-Expose-Headers': 'X-Total-Count',
          },
        }),
      );
      cy.intercept('GET', '/api/admin/simulation-sweeps?*', { body: [] });
      cy.intercept('POST', '/api/admin/simulations', (request) => {
        runs = [run];
        request.reply(201, run);
      }).as('start');
      let polls = 0;
      cy.intercept('GET', '/api/admin/simulations/r1', (request) => {
        polls += 1;
        const finished = { ...run, status: 'finished', progress: 3, criterionMet: true };
        // Al terminar, el historial también la tiene terminada
        if (polls >= 2) runs = [finished];
        request.reply(polls < 2 ? run : finished);
      });
      cy.intercept('GET', '/api/admin/simulations/r1/results', {
        href: '/api/admin/simulations/r1/results',
        replicas: 3,
        criterionMet: true,
        summary: {
          vehiclesUsed: { scenario: stat(42), baseline: stat(50) },
          averageOccupancy: { scenario: stat(1.4), baseline: stat(1.2) },
          vehiclesAvoidedPct: stat(16.4),
          requestsCoveredPct: stat(74.5),
          matchingP95Ms: stat(171),
          recoveryPct: null,
          legs: { toCampusAvoidedPct: stat(18), fromCampusAvoidedPct: stat(14.8) },
          tripStates: { finished: stat(40), expired: stat(22), cancelled: stat(0) },
        },
        series: [
          { slot: '07:00', vehicles: 8, baselineVehicles: 10 },
          { slot: '07:30', vehicles: 17, baselineVehicles: 20 },
        ],
      });
      visitWithSession('/admin/simulation', ['admin']);

      cy.contains('Aún no hay ejecuciones');
      cy.contains('ion-button', 'Ejecutar S1 frente a S0').click();
      cy.wait('@start').its('request.body').should('deep.equal', {
        scenario: 'S1',
        baselineScenario: 'S0',
        replicas: 3,
        seed: 20261201,
      });
      cy.contains('1/3 réplicas');

      cy.contains('3/3 réplicas · criterio cumplido', { timeout: 6000 });
      cy.contains('.results__kpi', 'Vehículos evitados').contains('16,4 %');
      cy.contains('.results__kpi', 'Evitados a la vuelta').contains('14,8 %');
      cy.contains('.results__kpi', 'Viajes de los conductores').contains('22 caducados');
      cy.get('svg[role="img"]')
        .should('have.attr', 'aria-label')
        .and('contain', '07:30: S0 20, S1 17');
      // La ejecución se sigue en su pantalla; la ruta vuelve al historial
      cy.location('pathname').should('eq', '/admin/simulation/runs/r1');
      cy.contains('h1', 'S1 frente a S0');
      // En escritorio, la ruta; en el móvil, «Atrás» en la cabecera: las dos
      // vuelven a la página anterior
      cy.go('back');
      cy.contains('.simulation__table tr', 'S1 frente a S0').contains(
        'ion-button',
        'Ver resultados',
      );
    });

    it('adjusts the assumptions of a run and tells it is exploratory', () => {
      cy.intercept('GET', '/api/admin/simulations/scenarios', [
        { ...SCENARIO_S1, '@type': 'SimulationScenario', id: 's1', replicas: 3 },
      ]);
      cy.intercept('GET', '/api/admin/simulations?*', { body: [] });
      cy.intercept('GET', '/api/admin/simulation-sweeps?*', { body: [] });
      cy.intercept('POST', '/api/admin/simulations', {
        statusCode: 409,
        body: { '@type': 'Error', code: 'SIMULATION_ALREADY_RUNNING', status: '409' },
      }).as('start');
      visitWithSession('/admin/simulation', ['admin']);

      cy.contains('summary', 'Ajustar supuestos').click();
      cy.contains('app-scenario-adjustments ion-input', 'Margen (min)').as('margin');
      cy.get('@margin').find('input').clear().type('90').blur();
      // El error se queda: Ionic lo quitaba al salir del campo
      cy.get('@margin').find('.error-text').should('be.visible').and('contain', 'De 5 a 60.');
      cy.contains('ion-button', 'Ejecutar S1').should('have.attr', 'disabled');

      cy.get('@margin').find('input').clear().type('30').blur();
      cy.get('@margin').find('.error-text').should('not.be.visible');
      cy.contains('summary', '1 cambio');

      // Los turnos del personal, de 5 en 5
      cy.contains('app-scenario-adjustments ion-input', 'Personal de mañana (%)').as('shifts');
      cy.get('@shifts').find('input').should('have.value', '80').clear().type('72').blur();
      cy.get('@shifts')
        .find('.error-text')
        .should('be.visible')
        .and('contain', 'De 50 a 100, de 5 en 5.');
      cy.get('@shifts').find('input').clear().type('70').blur();
      cy.contains('summary', '2 cambios');

      // El reparto entre conductores y pasajeros
      cy.contains('app-scenario-adjustments ion-input', 'Conducen, de quienes se apuntan (%)')
        .find('input')
        .should('have.value', '40')
        .clear()
        .type('50')
        .blur();
      cy.contains('summary', '3 cambios');

      // La ocupación sin la app, con dos decimales
      cy.contains('app-scenario-adjustments ion-input', 'Personas por coche sin la app (alumnos)')
        .find('input')
        .should('have.value', '1,2')
        .clear()
        .type('1,97')
        .blur();
      cy.contains('summary', '4 cambios');
      cy.contains('app-scenario-adjustments', 'Ejecución exploratoria');
      cy.contains('ion-button', 'Ejecutar S1 ajustado frente a S0').click();
      cy.wait('@start')
        .its('request.body')
        .should('deep.include', {
          scenario: 'S1',
          adjustments: {
            timeWindowMin: 30,
            driverShare: 0.5,
            staffMorningShare: 0.7,
            baselineOccupancy: 1.97,
          },
        });
    });

    it('runs a sensitivity analysis and compares its variants', () => {
      const variant = (value: number, avoided: number | null) => ({
        value,
        runId: avoided === null ? null : `r-${value}`,
        runHref: null,
        status: avoided === null ? null : 'finished',
        progress: avoided === null ? 0 : 3,
        vehiclesAvoidedPct: avoided,
        vehiclesAvoidedCiLow: avoided === null ? null : avoided - 1,
        vehiclesAvoidedCiHigh: avoided === null ? null : avoided + 1,
        requestsCoveredPct: avoided === null ? null : 40,
        rejectsNull: avoided === null ? null : true,
        criterionMet: avoided === null ? null : avoided >= 15,
      });
      const sweep = {
        '@type': 'SimulationSweep',
        id: 'w1',
        href: '/api/admin/simulation-sweeps/w1',
        scenario: 'S1',
        baselineScenario: 'S0',
        parameter: 'ownCarShare',
        replicas: 3,
        seed: 20261201,
        status: 'running',
        variants: [variant(0.2, 4), variant(0.5, null)],
        createdAt: '2026-11-09T22:00:00.000Z',
      };
      cy.intercept('GET', '/api/admin/simulations/scenarios', [
        { ...SCENARIO_S1, '@type': 'SimulationScenario', id: 's1', replicas: 3 },
      ]);
      cy.intercept('GET', '/api/admin/simulations?*', {
        body: [],
        headers: { 'X-Total-Count': '0', 'Access-Control-Expose-Headers': 'X-Total-Count' },
      });
      cy.intercept('GET', '/api/admin/simulation-sweeps?*', []);
      cy.intercept('POST', '/api/admin/simulation-sweeps', { statusCode: 201, body: sweep }).as(
        'sweep',
      );
      let polls = 0;
      cy.intercept('GET', '/api/admin/simulation-sweeps/w1', (request) => {
        polls += 1;
        request.reply(
          polls < 2
            ? sweep
            : { ...sweep, status: 'finished', variants: [variant(0.2, 4), variant(0.5, 18)] },
        );
      });
      visitWithSession('/admin/simulation', ['admin']);

      cy.contains('app-sensitivity-sweep ion-input', 'Valores (%)')
        .find('input')
        .clear()
        .type('20, 50');
      cy.contains('app-sensitivity-sweep ion-button', 'Analizar S1 con estos valores').click();
      cy.wait('@sweep')
        .its('request.body')
        .should('deep.equal', {
          scenario: 'S1',
          baselineScenario: 'S0',
          replicas: 3,
          seed: 20261201,
          parameter: 'ownCarShare',
          values: [0.2, 0.5],
        });

      cy.contains('app-sensitivity-sweep', 'Terminado', { timeout: 6000 });
      cy.get('app-sensitivity-chart .sweep-chart__dot').should('have.length', 2);
      cy.contains('app-sensitivity-sweep tbody tr', '50 %').should('contain', 'Cumplido');
    });

    it('lists all the incidents, starts the review of one and resolves it', () => {
      const inReview = {
        ...INCIDENT,
        status: 'in_review',
        reviewInProgress: {
          by: { id: 'admin-1', name: 'Admin UAL' },
          since: '2026-11-02T09:00:00.000Z',
        },
      };
      let current: object = INCIDENT;
      cy.intercept('GET', '/api/incidents?offset=*', {
        body: [INCIDENT],
        headers: { 'X-Total-Count': '1', 'Access-Control-Expose-Headers': 'X-Total-Count' },
      }).as('incidents');
      cy.intercept('GET', `/api/incidents/${INCIDENT.id}`, (request) => request.reply(current));
      cy.intercept('POST', `/api/incidents/${INCIDENT.id}/review/start`, (request) => {
        current = inReview;
        request.reply(inReview);
      }).as('start');
      cy.intercept('POST', `/api/incidents/${INCIDENT.id}/review`, {
        ...INCIDENT,
        status: 'reviewed',
      }).as('review');
      visitWithSession('/admin/incidents', ['admin']);

      // Todas por defecto: sin filtro de estado
      cy.wait('@incidents').its('request.query').should('not.have.property', 'status');
      cy.contains('tbody tr.incidents__row--danger', 'INC-0042').within(() => {
        cy.contains('Con el conductor');
        cy.contains('Roquetas de Mar → Campus UAL');
        cy.contains('a', 'Ver detalle').click();
      });

      cy.location('pathname').should('eq', `/admin/incidents/${INCIDENT.id}`);
      cy.contains('h1', 'INC-0042');
      cy.contains('.admin-heading__subtitle', 'Durante el viaje · Con el conductor');
      cy.contains('a', 'Javier Pardo').should('have.attr', 'href', '/admin/users/d1');
      cy.contains('.incident-moments__moment--done', 'Registrada');
      cy.contains('ion-button', 'Empezar revisión').click();
      cy.wait('@start');
      cy.contains('.incident-moments__moment--done', 'En revisión');
      cy.contains('ion-button', 'Marcar atendida').click();
      cy.get('app-reason-confirm-modal').within(() => {
        cy.get('ion-textarea textarea').type('Talked to both of them');
        cy.contains('ion-button', 'Marcar atendida').click();
      });
      cy.wait('@review')
        .its('request.body')
        .should('deep.equal', { resolution: 'Talked to both of them' });
    });

    it('lists the users, filters them and keeps the filters in the URL', () => {
      cy.intercept('GET', '/api/admin/users?*', (request) => {
        const isSuspended = request.query['status'] === 'suspended';
        request.reply({
          body: isSuspended ? [] : [USER_ROW],
          headers: {
            'X-Total-Count': isSuspended ? '0' : '1284',
            'Access-Control-Expose-Headers': 'X-Total-Count',
          },
        });
      }).as('users');
      visitWithSession('/admin/users', ['admin']);

      cy.wait('@users');
      cy.contains('h1', 'Usuarios');
      cy.get('.admin-users__own').should('contain.text', 'Admin UAL');
      cy.contains('.admin-users__own a', 'Ver mi perfil').should(
        'have.attr',
        'href',
        '/admin/users/admin-1',
      );
      cy.contains('tbody tr', 'Lucía Cortés').within(() => {
        cy.contains('Conductor · Pasajero');
        cy.contains('.status', '2 incidencias');
        cy.contains('a', 'Ver perfil').should('have.attr', 'href', `/admin/users/${USER_ROW.id}`);
      });
      cy.contains('.pagination__range', '1–20 de 1');

      visitWithSession('/admin/users?status=suspended', ['admin']);
      cy.contains('Ningún usuario coincide');
      cy.get('.admin-empty').contains('ion-button', 'Quitar filtros').click();
      cy.location('search').should('eq', '');
      cy.contains('tbody tr', 'Lucía Cortés');
    });

    it('sends users without the admin profile to their profile', () => {
      visitWithSession('/admin', ['passenger']);

      cy.location('pathname').should('eq', '/tabs/profile');
    });

    it('logs an admin without other profiles into the panel and keeps them there', () => {
      cy.intercept('POST', '/api/auth/login', accessToken(['admin']));
      cy.visit('/auth/login');
      cy.get('app-login ion-input[formControlName="email"] input').type('admin@ual.es');
      cy.get('app-login ion-input[formControlName="password"] input').type('secreta123');
      cy.contains('ion-button', 'Entrar').click();

      cy.location('pathname').should('eq', '/admin/trips');
      visitWithSession('/tabs/publish', ['admin']);
      cy.location('pathname').should('eq', '/admin/trips');
    });

    it('shows mobile account actions in the drawer and a direct desktop logout', () => {
      visitWithSession('/admin', ['admin']);
      if (viewport.name === 'mobile') {
        cy.get('.admin-mobile-header__menu-button').click();
        cy.get('.admin-mobile-menu__footer').should('contain', 'admin@ual.es');
        cy.get('.admin-mobile-menu__action').should('contain', 'Cerrar sesión');
        cy.get('.admin-mobile-menu__action').should('not.contain', 'Modo usuario');
      } else {
        cy.get('.admin-header__email').should('contain', 'admin@ual.es');
        cy.get('.admin-header__logout').should('contain', 'Cerrar sesión');
      }

      visitWithSession('/admin', ['passenger', 'admin']);
      if (viewport.name === 'mobile') {
        cy.get('.admin-mobile-header__menu-button').click();
        cy.contains('.admin-mobile-menu__action', 'Modo usuario').click();
        cy.location('pathname').should('match', /^\/tabs/);
      }
    });

    it('opens the panel from the profile of an administrator, with a loading screen', () => {
      visitWithSession('/tabs/profile', ['passenger', 'admin']);

      // La carga dura menos de un segundo: se apunta lo que enseña, para no
      // depender de mirarla a tiempo
      const messages: string[] = [];
      cy.get('app-context-switch-screen output').then(([output]) => {
        new MutationObserver(() => messages.push(output.innerText.trim())).observe(output, {
          childList: true,
          subtree: true,
        });
      });
      cy.contains('app-profile ion-card ion-item', 'Panel de administración').click();

      cy.location('pathname').should('eq', '/admin/trips');
      cy.wrap(messages).should('include', 'Abriendo el panel…');
      cy.get('.context-switch').should('not.exist');
    });
  });
}
