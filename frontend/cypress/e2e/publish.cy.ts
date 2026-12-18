import { chooseParking, choosePlace, VIEWPORTS } from '../support/e2e';

const EMAIL = 'lucia.cortes@ual.es';
const VEHICLE = {
  '@type': 'Vehicle',
  id: 'v1',
  href: '/api/vehicles/v1',
  plate: '1234BCD',
  plateCountry: 'ES',
  brand: 'SEAT',
  model: 'Ibiza',
  color: 'blue',
  engine: 'hybrid',
  capacity: 3,
  status: 'available',
  isDeclared: true,
};

function vehicleModal() {
  return cy.get('app-vehicle-modal', { includeShadowDom: true });
}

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

// Conductora nueva: sin vehículos ni declaración
function stubNewDriver(): void {
  cy.intercept('GET', '/api/users/me/publishing-status', {
    lateCancellations: 0,
    publishingSuspendedUntil: null,
  });
  cy.intercept('GET', '/api/users/me/driver-status', {
    hasLicenseDeclared: false,
    licenseDeclaredAt: null,
    activeVehicles: 0,
    isReady: false,
  });
  cy.intercept('GET', '/api/vehicles', []);
  cy.intercept('GET', '/api/legal-documents/vehicle_declaration?*', {
    type: 'vehicle_declaration',
    version: '1.0',
    content: '<p>Seguro e ITV</p>',
    changeType: 'major',
    summary: null,
    publishedAt: '2026-11-03T09:00:00.000Z',
  });
  cy.intercept('POST', '/api/vehicles', { statusCode: 201, body: VEHICLE }).as('registerVehicle');
  cy.intercept('POST', '/api/trips/plan', {
    statusCode: 200,
    body: {
      tripId: 'preview',
      distanceKm: 20,
      durationMin: 25,
      geometry: {
        type: 'LineString',
        coordinates: [
          [-2.6135, 36.7644],
          [-2.4042, 36.8282],
        ],
      },
      source: 'osrm',
      tripStatus: 'published',
      startedAt: null,
      estimatedArrivalAt: null,
    },
  });
  cy.intercept('PUT', '/api/users/me/driver-declaration', { hasLicenseDeclared: true }).as(
    'declare',
  );
  cy.intercept('POST', '/api/trips', (req) => {
    req.reply({ statusCode: 201, body: { id: 't1', ...req.body } });
  }).as('publish');
}

for (const viewport of VIEWPORTS) {
  const isDesktop = viewport.width >= 768;

  describe(`Publish trip (${viewport.name})`, () => {
    beforeEach(() => {
      cy.viewport(viewport.width, viewport.height);
      stubNewDriver();
      cy.intercept('POST', '/api/auth/login', accessToken());
      cy.visit('/auth/login');
      cy.get('app-login ion-input[formControlName="email"] input').type(EMAIL);
      cy.get('app-login ion-input[formControlName="password"] input').type('secreta123');
      cy.contains('ion-button', 'Entrar').click();
      cy.location('pathname').should('eq', '/tabs/live');
      cy.contains(isDesktop ? 'app-tabs .top-nav__link' : 'ion-tab-button', 'Publicar').click();
      cy.location('pathname').should('eq', '/tabs/publish');
    });

    it('goes through the steps: route, first vehicle, review with the declaration and published', () => {
      // 1 · Trayecto: «Siguiente» sin la dirección ni el parking se queda en el
      // paso y dice qué falta; el aviso cambia al elegir y se va al completarlo
      cy.get('app-publish-trip [aria-current="step"]').should('contain', 'Trayecto');
      cy.contains('app-publish-trip ion-button', 'Siguiente').click();
      cy.get('app-publish-trip .publish__missing[role="alert"]').should(
        'contain',
        'Falta elegir el origen y el destino.',
      );
      cy.get('app-publish-trip [aria-current="step"]').should('contain', 'Trayecto');
      choosePlace('app-publish-trip', 'Roquetas de Mar');
      cy.get('app-publish-trip .route-fields__parking-input').should('have.prop', 'value', '');
      cy.get('app-publish-trip .publish__missing').should('contain', 'Falta elegir el destino.');
      chooseParking('app-publish-trip', 'Parking P1');
      cy.get('app-publish-trip .publish__missing').should('not.exist');
      cy.contains('app-publish-trip ion-button', 'Siguiente').click();

      // 2 · Vehículo: sin ninguno, se registra en una ventana y queda elegido
      cy.location('search').should('eq', '?step=2');
      cy.contains('app-publish-trip', 'Aún no tienes vehículos');
      cy.contains('app-publish-trip .vehicle-picker__add', 'Añadir vehículo').click();
      vehicleModal()
        .find('app-brand-field ion-input input', { includeShadowDom: true })
        .type('sea');
      // La marca se elige de la lista que filtra lo escrito
      vehicleModal().contains('.brand-field__option', 'SEAT').click();
      vehicleModal()
        .find('ion-input[formControlName="model"] input', { includeShadowDom: true })
        .type('Ibiza');
      // Color y motor, a la vista: un toque en su círculo (la label, con el
      // icono encima del radio; el nombre va en el radio, para los lectores
      // de pantalla)
      vehicleModal().find('.vehicle-form__color:has(input[aria-label="Azul"])').click();
      vehicleModal().find('.vehicle-form__engine:has(input[aria-label="Híbrido"])').click();
      vehicleModal().contains('legend', 'Color · Azul');
      vehicleModal().contains('legend', 'Motor · Híbrido');
      vehicleModal()
        .find('ion-input[formControlName="plate"] input', { includeShadowDom: true })
        .type('1234 bcd');
      // 5 asientos por defecto; uno menos: 4 (3 plazas para pasajeros)
      vehicleModal()
        .find('button[aria-label="Una plaza menos"]', { includeShadowDom: true })
        .click();
      vehicleModal().should('contain', 'Asientos totales del vehículo.');
      // La declaración del vehículo (seguro e ITV), al registrarlo
      vehicleModal().find('app-declaration-field ion-checkbox', { includeShadowDom: true }).click();
      vehicleModal()
        .contains('ion-button', 'Registrar vehículo', { includeShadowDom: true })
        .click();
      cy.wait('@registerVehicle').its('request.body').should('deep.equal', {
        brand: 'SEAT',
        model: 'Ibiza',
        color: 'blue',
        engine: 'hybrid',
        plate: '1234BCD',
        plateCountry: 'ES',
        capacity: 3,
        declarationVersion: '1.0',
      });
      cy.get('app-publish-trip .vehicle-card--selected').should('contain', 'SEAT Ibiza');
      cy.get('app-publish-trip .vehicle-card--selected').should('contain', 'Azul');
      cy.contains('app-publish-trip ion-button', 'Siguiente').click();

      // 3 · Revisión: el resumen y, la primera vez, la declaración
      cy.get('app-publish-trip [aria-current="step"]').should('contain', 'Revisión');
      cy.get('app-publish-trip .route-timeline__stop').first().should('contain', 'Roquetas de Mar');
      cy.get('app-publish-trip .publish__back')
        .should('contain', 'Atrás')
        .and('have.attr', 'aria-label', 'Atrás, volver a Vehículo');
      cy.contains('app-publish-trip ion-button', 'Publicar viaje').should('have.attr', 'disabled');
      cy.get('app-publish-trip app-declaration-field ion-checkbox').click();
      cy.contains('app-publish-trip ion-button', 'Publicar viaje').click();

      cy.wait('@declare');
      cy.wait('@publish')
        .its('request.body')
        .should('include', { vehicleId: 'v1', offeredSeats: 1 });

      // 4 · Publicado: la enhorabuena, sin volver atrás, y qué hacer ahora
      cy.contains('app-publish-trip', '¡Enhorabuena! Has publicado un viaje.');
      cy.contains('app-publish-trip', 'Gracias por compartir tu coche');
      cy.contains('app-publish-trip button', 'Volver a').should('not.exist');
      cy.contains('app-publish-trip ion-button', 'Ver tus viajes');
      cy.contains('app-publish-trip button', 'Publicar otro viaje').click();
      cy.get('app-publish-trip [aria-current="step"]').should('contain', 'Trayecto');
    });
  });
}
