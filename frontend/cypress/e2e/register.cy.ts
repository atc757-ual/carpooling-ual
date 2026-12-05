import { VIEWPORTS } from '../support/e2e';

const REGISTER_URL = '/api/auth/register';

function fillForm(email: string): void {
  cy.get('ion-input[formControlName="firstName"] input').type('Mario');
  cy.get('ion-input[formControlName="lastName"] input').type('Pérez Gil');
  cy.get('ion-input[formControlName="phone"] input.native-input').type('612 345 678');
  cy.get('ion-input[formControlName="email"] input').type(email);
  cy.get('ion-input[formControlName="password"] input').type('secreta123');
  cy.get('ion-checkbox[formControlName="acceptedTerms"]').click();
}

for (const viewport of VIEWPORTS) {
  describe(`Register (${viewport.name})`, () => {
    beforeEach(() => {
      cy.viewport(viewport.width, viewport.height);
      cy.visit('/auth/register');
    });

    it('sends the account data, with a Spanish phone in international format', () => {
      cy.intercept('POST', REGISTER_URL, { statusCode: 202 }).as('register');

      fillForm('mario.perez@ual.es');
      cy.contains('ion-button', 'Crear mi cuenta').click();

      cy.wait('@register').its('request.body').should('deep.equal', {
        firstName: 'Mario',
        lastName: 'Pérez Gil',
        phone: '+34612345678',
        email: 'mario.perez@ual.es',
        password: 'secreta123',
        acceptedTerms: true,
        language: 'es',
      });
      cy.location('pathname').should('eq', '/auth/verify');
      cy.contains('h1', 'Verifica tu correo').should('be.visible');
      cy.location('search').should('eq', '');
    });

    it('shows the flag of the prefix and the Spanish number in groups of three', () => {
      cy.get('app-phone-prefix-select .prefix-select__trigger .fi').should('have.class', 'fi-es');

      cy.get('ion-input[formControlName="phone"] input.native-input').type('612345678');

      cy.get('ion-input[formControlName="phone"] input.native-input').should(
        'have.value',
        '612 345 678',
      );
    });

    it('sends a foreign phone with the prefix chosen in the country list', () => {
      cy.intercept('POST', REGISTER_URL, { statusCode: 202 }).as('register');
      fillForm('mario.perez@ual.es');

      cy.get('app-phone-prefix-select .prefix-select__trigger').click();
      // La ventana «Código del país»: se busca por el nombre y cada país lleva
      // su bandera y su prefijo
      cy.get('app-phone-prefix-modal ion-searchbar input').type('ital');
      cy.contains('app-phone-prefix-modal ion-item', 'Italia')
        .should('contain', '+39')
        .find('.fi-it')
        .should('be.visible');
      cy.contains('app-phone-prefix-modal ion-item', 'Italia').click();
      // Se cierra al elegir
      cy.get('app-phone-prefix-modal').should('not.exist');
      cy.get('app-phone-prefix-select .prefix-select__trigger').should('contain', '+39');
      cy.get('ion-input[formControlName="phone"] input.native-input').clear();
      cy.get('ion-input[formControlName="phone"] input.native-input').type('333 123 4567');
      cy.contains('ion-button', 'Crear mi cuenta').click();

      cy.wait('@register').its('request.body.phone').should('equal', '+393331234567');
    });

    it('registers without a phone: it is optional and is not sent', () => {
      cy.intercept('POST', REGISTER_URL, { statusCode: 202 }).as('register');

      fillForm('mario.perez@ual.es');
      cy.get('ion-input[formControlName="phone"] input.native-input').clear();
      cy.contains('Teléfono de contacto (opcional)');
      cy.contains('ion-button', 'Crear mi cuenta').click();

      cy.wait('@register').its('request.body').should('not.have.property', 'phone');
    });

    it('does not let type digits or symbols in the name', () => {
      cy.get('ion-input[formControlName="firstName"] input').type('Mario_2!');

      cy.get('ion-input[formControlName="firstName"] input').should('have.value', 'Mario');
    });

    it('explains which names are allowed', () => {
      cy.get('ion-input[formControlName="firstName"] input').type('-Mario').blur();

      cy.contains(
        'ion-input[formControlName="firstName"]',
        'Usa solo letras; entre palabras, un espacio, un guion o un apóstrofo.',
      ).should('be.visible');
    });

    it('shows the API error when the email is already registered', () => {
      cy.intercept('POST', REGISTER_URL, {
        statusCode: 409,
        body: {
          '@type': 'Error',
          code: 'EMAIL_ALREADY_REGISTERED',
          reason: 'Email already registered',
          message: 'There is already an account with this email',
          status: '409',
        },
      }).as('register');

      fillForm('mario.perez@ual.es');
      cy.contains('ion-button', 'Crear mi cuenta').click();

      cy.wait('@register');
      cy.get('ion-toast')
        .shadow()
        .find('.toast-message')
        .should('contain', 'Ya hay una cuenta con este correo.');
    });

    // El botón nunca se desactiva (con Tab no se encontraría): al pulsarlo con
    // algo mal, marca los errores y lleva el foco al primero
    it('keeps the button enabled and, when pressed, goes to the first field missing', () => {
      cy.intercept('POST', REGISTER_URL, { statusCode: 202 }).as('register');
      const submit = 'ion-button[type="submit"]';
      cy.get(submit).should('not.have.attr', 'disabled');

      cy.get(submit).click();
      cy.focused().closest('ion-input').should('have.attr', 'formControlName', 'firstName');

      fillForm('mario.perez@ual.es');
      cy.get('ion-checkbox[formControlName="acceptedTerms"]').click();
      cy.get(submit).click();
      cy.focused().closest('ion-checkbox').should('have.attr', 'formControlName', 'acceptedTerms');
      cy.get('@register.all').should('have.length', 0);
    });

    it('opens the privacy policy without checking the box', () => {
      // La versión vigente sale del backend
      cy.intercept('GET', '/api/legal-documents/privacy?*', {
        type: 'privacy',
        version: '1.0',
        content: '<h2>Tus derechos</h2><p>Acceso, rectificación y supresión.</p>',
        publishedAt: '2026-11-01T10:00:00.000Z',
      });
      cy.contains('button', 'política de privacidad').click();

      cy.get('ion-modal').contains('ion-title', 'Política de privacidad').should('be.visible');
      cy.get('ion-modal').contains('h2', 'Tus derechos').should('exist');
      // Los textos legales se cierran con «Entendido», al final del texto
      cy.get('ion-modal').contains('ion-button', 'Entendido').click();
      cy.get('ion-modal').should('not.exist');
      cy.get('ion-checkbox[formControlName="acceptedTerms"]').should(
        'not.have.class',
        'checkbox-checked',
      );
    });

    it('goes back to the welcome screen', () => {
      const backButton =
        viewport.name === 'mobile' ? 'ion-header .back-button' : '.top-bar .back-button';
      cy.get(backButton).click();
      cy.location('pathname').should('eq', '/auth/welcome');
    });

    it('links to the login screen', () => {
      cy.contains('ion-button', 'Inicia sesión').click();
      cy.location('pathname').should('eq', '/auth/login');
    });
  });
}
