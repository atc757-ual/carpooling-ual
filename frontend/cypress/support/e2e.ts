// Se carga antes de cada fichero de tests e2e.

// Tamaños de pantalla en los que se prueba cada pantalla: el móvil del diseño
// y un escritorio (el layout cambia desde 768px)
export const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

// Municipio que en los tests queda fuera de la zona de servicio
export const UNCOVERED_PLACE = 'Vera';

// API de lugares simulada en todos los tests (sin backend ni CartoCiudad):
// - los parkings P1 y P3;
// - cada texto escrito se sugiere tal cual, como una dirección de Almería;
// - al elegirla, está en la zona salvo si empieza por UNCOVERED_PLACE
// Catálogos simulados en todos los tests: unas marcas, los 8 colores y
// algunas opciones de las preferencias
const VEHICLE_COLORS = [
  ['white', 'Blanco', '#ffffff'],
  ['black', 'Negro', '#202124'],
  ['grey', 'Gris', '#808080'],
  ['silver', 'Plata', '#c0c0c0'],
  ['blue', 'Azul', '#2673c9'],
  ['red', 'Rojo', '#d83b3b'],
  ['green', 'Verde', '#31865b'],
  ['other', 'Otro', '#8b6f9b'],
].map(([key, name, hex]) => ({ key, name, hexLight: hex, hexDark: hex, isActive: true }));

beforeEach(() => {
  // El recorrido de bienvenida y los permisos ya ofrecidos: sus ventanas
  // taparían la pantalla que se prueba
  cy.on('window:before:load', (win) => {
    win.localStorage.setItem('CapacitorStorage.tour.shown', 'true');
    win.localStorage.setItem('CapacitorStorage.permissions.intro-shown', 'true');
    win.localStorage.setItem('CapacitorStorage.permissions.push-offered-at', String(Date.now()));
  });
  cy.intercept('GET', '/api/catalogs/vehicle-brands?*', [
    { key: 'seat', name: 'SEAT' },
    { key: 'skoda', name: 'Škoda' },
  ]);
  cy.intercept('GET', '/api/catalogs/vehicle-colors?*', VEHICLE_COLORS);
  // Sin versiones nuevas de los documentos legales por aceptar
  cy.intercept('GET', '/api/users/me/legal-documents/pending', []);
  cy.intercept('GET', '/api/catalogs/travel-preferences?*', [
    {
      key: 'conversation-chatty',
      preference: 'conversation',
      value: 'chatty',
      name: 'Charlar',
      nameEn: 'Chatting',
      isActive: true,
    },
    {
      key: 'music-soft',
      preference: 'music',
      value: 'soft',
      name: 'Música suave',
      nameEn: 'Soft music',
      isActive: true,
    },
  ]);
  cy.intercept('GET', '/api/campus-parkings*', [
    { id: 'p1', name: 'Parking P1', location: { type: 'Point', coordinates: [-2.4045, 36.8322] } },
    { id: 'p3', name: 'Parking P3', location: { type: 'Point', coordinates: [-2.4068, 36.8291] } },
  ]);
  cy.intercept('GET', /\/api\/places\?/, (req) => {
    const text = String(req.query['q']);
    const name = `${text}, 1`;
    req.reply([{ id: encodeURIComponent(name), name, locality: 'Almería' }]);
  });
  // La dirección de un punto (ubicación del dispositivo o pin del mapa)
  cy.intercept('GET', /\/api\/places\/reverse\?/, {
    id: 'lachambre-4',
    name: 'Calle Lachambre, 4',
    locality: 'Almería',
    municipality: 'Almería',
    location: { type: 'Point', coordinates: [-2.46381, 36.8381] },
    isCovered: true,
  });
  // Los tiles del mapa, vacíos (sin pedirlos a OpenStreetMap)
  cy.intercept('GET', 'https://tile.openstreetmap.org/**', { statusCode: 204 });
  cy.intercept('GET', /\/api\/places\/[^?/]+$/, (req) => {
    const name = decodeURIComponent(req.url.split('/').pop() ?? '');
    const isCovered = !name.startsWith(UNCOVERED_PLACE);
    req.reply({
      id: encodeURIComponent(name),
      name,
      locality: 'Almería',
      municipality: isCovered ? 'Almería' : UNCOVERED_PLACE,
      location: { type: 'Point', coordinates: [-2.46, 36.84] },
      isCovered,
    });
  });
});

// Escribe una dirección en el campo de dirección de ese bloque y elige la
// sugerencia
export function choosePlace(scope: string, place: string): void {
  cy.get(`${scope} app-place-field input`).then(($input) => {
    if ($input.prop('readOnly')) {
      // Móvil: el campo abre la búsqueda en una hoja; se escribe y se elige allí
      cy.wrap($input).click();
      cy.get('app-place-search-modal ion-searchbar input').clear();
      cy.get('app-place-search-modal ion-searchbar input').type(place);
      cy.contains('app-place-search-modal .place-search__results ion-item', place).click();
      // La hoja se cierra y después pasa la dirección al campo
      cy.get(`${scope} app-place-field input`).invoke('val').should('contain', place);
    } else {
      cy.wrap($input).clear();
      cy.wrap($input).type(place);
      cy.contains(`${scope} .place-field__suggestion`, place).click();
    }
  });
}

// Elige el parking del campus (empieza vacío en Buscar y en Publicar)
export function chooseParking(scope: string, parking: string): void {
  cy.window().then((win) => {
    cy.get(`${scope} .route-fields__parking-input input`).click();
    if (win.matchMedia('(min-width: 768px)').matches) {
      cy.contains(`${scope} .route-fields__option`, parking).click();
    } else {
      cy.contains('app-parking-sheet .parking-sheet__choose', parking).click();
    }
  });
}

// Elige la hora de Buscar (empieza vacía): abre su ventana y acepta la que
// propone, dentro de media hora, con el margen por defecto (30 min)
export function chooseTime(scope: string): void {
  cy.get(`${scope} app-time-range-field .time-range__box`).click();
  cy.contains('ion-modal.location-dialog ion-button', 'Aceptar').click();
  cy.get(`${scope} app-time-range-field .time-range__value`).should('not.contain', 'Elige hora');
}

// La ubicación del navegador simulada (Calle Lachambre, Almería) y el estado
// de su permiso: 'prompt' (aún no se ha preguntado) o 'granted' (ya se dio)
export function stubLocation(permission: PermissionState): void {
  cy.window().then((win) => {
    cy.stub(win.navigator.permissions, 'query').resolves({ state: permission });
    cy.stub(win.navigator.geolocation, 'getCurrentPosition').callsFake(
      (onSuccess: PositionCallback) =>
        onSuccess({
          coords: { latitude: 36.8381, longitude: -2.4637, accuracy: 5 },
          timestamp: Date.now(),
        } as GeolocationPosition),
    );
  });
}

// La ventana que ofrece la ubicación al entrar taparía lo que prueba cada
// pantalla: se da por descartada («Ahora no»), como en el dispositivo de quien
// ya la vio (clave de Preferences en el navegador: CapacitorStorage.*)
Cypress.on('window:before:load', (win) => {
  win.localStorage.setItem('CapacitorStorage.location.offer-dismissed', 'later');
  if (!win.localStorage.getItem('carpooling_language')) {
    win.localStorage.setItem('carpooling_language', 'es');
  }
});
