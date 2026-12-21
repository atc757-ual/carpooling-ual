import { chooseParking, choosePlace, chooseTime, VIEWPORTS } from '../support/e2e';

const EMAIL = 'mario.perez@ual.es';

// Un viaje compatible (matching): sale 32 min antes y llega a las 07:52
// de mañana, con 3 min de desvío
function tripMatch() {
  const arrival = new Date();
  arrival.setDate(arrival.getDate() + 1);
  arrival.setHours(7, 52, 0, 0);
  return {
    '@type': 'TripMatch',
    id: 't1',
    href: '/api/trips/t1',
    driver: {
      id: 'd1',
      name: 'Lucía Cortés',
      avatarKey: 'sun',
      tripCount: 0,
      rating: null,
    },
    departureAt: new Date(arrival.getTime() - 32 * 60_000).toISOString(),
    arrivalAt: arrival.toISOString(),
    availableSeats: 2,
    detourMin: 3,
    pickupAt: null,
    stop: null,
    timeDifferenceMin: -8,
    score: 0.86,
  };
}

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
      email: EMAIL,
      phone: '+34612345678',
      profiles,
    },
  };
}

// Se entra como en la app, por el login, con esos perfiles
function logIn(profiles: string[]): void {
  cy.intercept('POST', '/api/auth/login', accessToken(profiles));
  cy.visit('/auth/login');
  cy.get('app-login ion-input[formControlName="email"] input').type(EMAIL);
  cy.get('app-login ion-input[formControlName="password"] input').type('secreta123');
  cy.contains('ion-button', 'Entrar').click();
  // Se entra por Inicio; Buscar, en su pestaña (la del móvil o la de escritorio)
  cy.location('pathname').should('eq', '/tabs/live');
  cy.contains('app-tabs .top-nav__link:visible, app-tabs ion-tab-button:visible', 'Buscar').click();
  cy.location('pathname').should('eq', '/tabs/search');
}

// Busca desde Buscar, donde deja el login
function searchTrips(place: string): void {
  choosePlace('app-trip-search app-trip-search-form', place);
  chooseParking('app-trip-search app-trip-search-form', 'Parking P1');
  chooseTime('app-trip-search app-trip-search-form');
  cy.contains('app-trip-search app-trip-search-form ion-button', 'Buscar viaje').click();
  cy.location('pathname').should('eq', '/tabs/search/results');
}

for (const viewport of VIEWPORTS) {
  const isDesktop = viewport.width >= 768;

  // A otra pestaña: con el menú de arriba en escritorio y la barra en el móvil
  const goTo = (label: string): void => {
    cy.contains(isDesktop ? 'app-tabs .top-nav__link' : 'ion-tab-button', label).click();
  };

  describe(`Search (${viewport.name})`, () => {
    beforeEach(() => {
      cy.viewport(viewport.width, viewport.height);
      cy.intercept('POST', '/api/trips/search', [tripMatch()]).as('search');
      cy.intercept('GET', '/api/trips/t1', {
        '@type': 'Trip',
        id: 't1',
        departureAt: tripMatch().departureAt,
        origin: { type: 'Point', coordinates: [-2.6146, 36.7642] },
        destination: { type: 'Point', coordinates: [-2.4, 36.83] },
        code: 'VJ-0001',
        originName: 'Roquetas de Mar',
        destinationName: 'Campus UAL · Parking P1',
        status: 'published',
        driver: {
          id: 'd1',
          name: 'Lucía Cortés',
          avatarKey: 'sun',
          preferences: { conversation: 'quiet', music: 'soft', smoking: 'no', pets: null },
          tripCount: 0,
          rating: null,
        },
        vehicle: { brand: 'Seat', model: 'Ibiza', color: 'white' },
        offeredSeats: 3,
        availableSeats: 2,
        maxDetourMin: 10,
        startedAt: null,
        vehicleId: 'v1',
      });
      cy.intercept('GET', '/api/trips/t1/route', {
        '@type': 'TripRoute',
        tripId: 't1',
        distanceKm: 12,
        durationMin: 32,
        geometry: {
          type: 'LineString',
          coordinates: [
            [-2.6146, 36.7642],
            [-2.4, 36.83],
          ],
        },
        source: 'osrm',
        tripStatus: 'published',
        startedAt: null,
        estimatedArrivalAt: tripMatch().arrivalAt,
      });
      cy.intercept('GET', '/api/avatars', [
        {
          '@type': 'Avatar',
          id: 'sun',
          href: '/api/avatars/sun',
          name: 'Sol',
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" /></svg>',
        },
      ]);
      // Aún sin solicitudes de plaza
      cy.intercept('GET', '/api/users/me/requests*', []);
      logIn(['passenger']);
      goTo('Buscar');
    });

    it('shows the compatible trips', () => {
      searchTrips('Roquetas de Mar');

      // El resumen de la búsqueda, con el trayecto
      cy.contains('app-search-results app-route-timeline', 'Roquetas de Mar');
      cy.wait('@search').its('request.body').should('include', { parkingId: 'p1', seats: 1 });
      cy.contains('app-search-results', '1 viaje encontrado').should('be.visible');
      cy.contains('app-search-results', /llega a destino a las/i).should('be.visible');
      cy.contains('app-search-results app-trip-result-card', 'Lucía Cortés').should('be.visible');
      cy.contains('app-search-results app-trip-result-card app-route-text', '07:20').should(
        'contain.text',
        '07:52',
      );
      cy.contains('app-search-results app-trip-result-card', 'Conduce: Lucía Cortés').should(
        'be.visible',
      );
      cy.contains('app-search-results app-trip-result-card', 'sale a las 07:20').should(
        'be.visible',
      );
    });

    it('requests a seat from the trip and shows it pending', () => {
      const createdAt = new Date().toISOString();
      const newRequest = {
        '@type': 'SeatRequest',
        id: 'r1',
        trip: { id: 't1' },
        passenger: { id: 'user-1', name: 'Mario Pérez' },
        status: 'pending',
        seats: 1,
        direction: 'to-campus',
        pickupLocation: { type: 'Point', coordinates: [-2.46, 36.84] },
        pickupName: 'Roquetas de Mar',
        pickupAt: null,
        requestedAt: createdAt,
        answeredAt: null,
        cancelledAt: null,
        isPriority: false,
        vehiclePlate: null,
      };
      let requests = [] as (typeof newRequest)[];
      cy.intercept('POST', '/api/trips/t1/requests', (req) => {
        requests = [newRequest];
        req.reply({ statusCode: 201, body: newRequest });
      }).as('request');
      cy.intercept('GET', '/api/users/me/requests*', (req) => {
        req.reply(requests);
      });
      // El detalle de la plaza recién pedida, por su id
      cy.intercept('GET', '/api/requests/r1', newRequest);
      searchTrips('Roquetas de Mar');
      cy.get('app-search-results app-trip-result-card ion-item.trip-card').click();

      cy.contains('app-trip-detail ion-button', 'Solicitar 1 plaza').click();

      cy.wait('@request')
        .its('request.body')
        .should('deep.equal', {
          seats: 1,
          direction: 'to-campus',
          pickupLocation: { type: 'Point', coordinates: [-2.46, 36.84] },
          pickupName: 'Roquetas de Mar, 1',
        });
      cy.location('pathname').should('eq', '/tabs/trips/requests/r1');
      cy.contains('app-passenger-request-detail', 'Tu solicitud está en manos de Lucía').should(
        'be.visible',
      );
      cy.contains('app-passenger-request-detail', 'Plazas que pides').should('be.visible');
      cy.contains('app-passenger-request-detail ion-button', 'Cancelar solicitud').should(
        'be.visible',
      );
    });

    it('opens a trip and comes back to the same search', () => {
      searchTrips('Roquetas de Mar');

      cy.get('app-search-results app-trip-result-card ion-item.trip-card').click();

      cy.location('pathname').should('eq', '/tabs/search/trips/t1');
      // El mismo viaje de la búsqueda, con quien conduce y cómo se pide plaza
      cy.get('app-trip-detail .route-timeline__stop').first().should('contain', 'Roquetas de Mar');
      cy.get('app-trip-detail .route-timeline__stop').last().should('contain', 'Parking P1');
      cy.get('app-trip-detail app-trip-route-map').should('be.visible');
      cy.get('app-trip-detail .trip-route-map__canvas').should('have.attr', 'role', 'region');
      cy.contains('app-trip-detail app-trip-driver', 'Lucía Cortés').should('be.visible');
      cy.contains('app-trip-detail .notice', 'Primero solicitas y Lucía decide').should(
        'be.visible',
      );
      if (isDesktop) {
        // Por los breadcrumbs: Buscar viaje › Tu búsqueda › Detalle
        cy.get('app-tabs .greeting-bar ion-breadcrumb').should('have.length', 3);
        cy.contains('app-tabs .greeting-bar ion-breadcrumb', 'Tu búsqueda').click();
      } else {
        cy.contains('app-tabs .app-header ion-title', 'Detalle del viaje').should('be.visible');
        cy.get('app-tabs .app-header .back-button').click();
      }

      cy.location('pathname').should('eq', '/tabs/search/results');
      cy.contains('app-search-results app-trip-result-card', 'Lucía Cortés').should('be.visible');
    });

    it('edits the search in a window and shows the new results', () => {
      searchTrips('Roquetas de Mar');

      cy.get('app-search-results .search-results__edit-icon').filter(':visible').click();
      choosePlace('ion-modal', 'Huércal de Almería');
      cy.contains('ion-modal app-trip-search-form ion-button', 'Buscar viaje').click();

      cy.get('ion-modal app-trip-search-form').should('not.exist');
      cy.location('pathname').should('eq', '/tabs/search/results');
      cy.contains('app-search-results app-route-timeline', 'Huércal de Almería');
    });

    it('says when there are no trips', () => {
      cy.intercept('POST', '/api/trips/search', []).as('empty');
      searchTrips('Roquetas de Mar');

      // El rango de horas (30 min por defecto), no el margen ±
      cy.wait('@empty').its('request.body').should('include', { rangeMin: 30 });
      cy.contains('app-search-results', 'Aún no hay viajes para esa hora').should('be.visible');
      // Con rango no se ofrece ampliar el margen ±
      cy.contains('app-search-results ion-button', 'Ampliar margen').should('not.exist');
    });

    it('keeps the search in Buscar and starts a new one with the form empty', () => {
      searchTrips('Roquetas de Mar');

      // De vuelta a Buscar (la pestaña recordaría Tu búsqueda): la flecha en
      // el móvil, las migas en escritorio
      if (isDesktop) {
        cy.contains('app-tabs .greeting-bar ion-breadcrumb', 'Buscar viaje').click();
      } else {
        cy.get('app-tabs .app-header .back-button').click();
      }
      cy.location('pathname').should('eq', '/tabs/search');
      cy.get('app-trip-search app-place-field input').should('have.value', 'Roquetas de Mar, 1');

      cy.contains('app-trip-search .search-form__new', 'Nueva búsqueda').click();

      cy.get('app-trip-search app-place-field input').should('have.value', '');
      cy.contains('app-trip-search .search-form__new', 'Nueva búsqueda').should('not.exist');
    });

    it('shows the search card with the questions', () => {
      goTo('Buscar');

      // El saludo con el nombre va en la cabecera del layout (BrandGreeting)
      cy.contains('app-tabs app-brand-greeting', '¡Hola, Mario!').should('exist');
      cy.get('app-trip-search app-trip-search-form').should('be.visible');
      cy.contains('app-trip-search', 'Preguntas frecuentes').should('be.visible');
      cy.contains('app-trip-search .quick-faqs__more', 'Ver todas las preguntas').should(
        'have.attr',
        'href',
        '/tabs/help',
      );
    });
  });
}
