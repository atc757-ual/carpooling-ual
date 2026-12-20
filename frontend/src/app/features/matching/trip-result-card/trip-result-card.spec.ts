import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { TravelPreferences } from '../../../core/models/travel-preferences.model';
import { TripResult } from '../../../core/models/trip-result.model';
import { TravelPreferencesStore } from '../../../core/services/catalogs/travel-preferences.store';
import { AvatarsService } from '../../../core/services/users/avatars.service';
import { TripResultCard } from './trip-result-card';

// Las preferencias ya con su texto (el catálogo real lo prueba su store)
const PREFERENCE_TEXTS = ['Charlar', 'Música suave', 'No se fuma', 'Mascota en transportín'];
const PREFERENCES = {} as TravelPreferences;

const TRIP: TripResult = {
  id: 'trip-1',
  direction: 'to-campus',
  arrivalAt: '2026-10-27T08:12:00.000Z',
  departureTime: '07:40',
  arrivalTime: '08:12',
  origin: 'Roquetas de Mar',
  destination: 'Campus UAL · Parking P1',
  driver: {
    name: 'Lucía Cortés',
    avatarKey: null,
    tripCount: 42,
    rating: 4.8,
    isEmailVerified: true,
  },
  freeSeats: 2,
  pickupDetourMinutes: 3,
  passengerStop: 'Av. Carlos III, 12',
};

describe('TripResultCard', () => {
  function render(
    trip: TripResult,
    flags: { isRequested?: boolean; isBestMatch?: boolean; isPreferenceMatch?: boolean } = {},
  ): HTMLElement {
    TestBed.configureTestingModule({
      imports: [TripResultCard],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: AvatarsService, useValue: { getGraphic: () => Promise.resolve(null) } },
        {
          provide: TravelPreferencesStore,
          useValue: {
            format: (preferences?: TravelPreferences) => (preferences ? PREFERENCE_TEXTS : []),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(TripResultCard);
    fixture.componentRef.setInput('trip', trip);
    fixture.componentRef.setInput('isRequested', flags.isRequested ?? false);
    fixture.componentRef.setInput('isBestMatch', flags.isBestMatch ?? false);
    fixture.componentRef.setInput('isPreferenceMatch', flags.isPreferenceMatch ?? false);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (root: HTMLElement, selector: string): string | undefined =>
    root.querySelector(selector)?.textContent?.trim();

  it('shows times, free seats, the detour and when it leaves', () => {
    const root = render(TRIP);

    expect(text(root, '.trip-card__times')).toBe('07:40 →  a 08:12');
    expect(text(root, '.trip-card__seats')).toBe('2 plazas');
    expect(text(root, '.trip-card__pickup')).toBe('Desvío de 3 min · sale a las 07:40');
    expect(root.querySelector('.trip-card')?.classList).toBeTruthy();
  });

  it('warns when it may leave late, and not otherwise', () => {
    expect(text(render({ ...TRIP, expectedDelayMin: 12 }), '.trip-card__delay')).toBe(
      'Puede salir unos 12 min tarde: su conductor aún está en otro viaje',
    );
    TestBed.resetTestingModule();
    expect(render(TRIP).querySelector('.trip-card__delay')).toBeNull();
  });

  it('says the trip is on its way when there is no detour', () => {
    const root = render({ ...TRIP, pickupDetourMinutes: 0 });

    expect(text(root, '.trip-card__pickup')).toBe('En su ruta · sale a las 07:40');
  });

  it('gives the pickup time and, at stops, the stop and the walk', () => {
    const atPoint = render({ ...TRIP, pickupTime: '07:52' });
    expect(text(atPoint, '.trip-card__pickup')).toBe('Desvío de 3 min · te recoge a las 07:52');

    TestBed.resetTestingModule();
    const atStop = render({
      ...TRIP,
      pickupTime: '07:52',
      pickupStop: { id: 's1', name: 'Av. Cabo de Gata', walkingDistanceM: 347 },
    });
    expect(text(atStop, '.trip-card__pickup')).toBe(
      'En la parada Av. Cabo de Gata (a 350 m) · a las 07:52',
    );
  });

  it('shows only the name of who drives (the rest, in the detail)', () => {
    const root = render(TRIP);

    expect(text(root, '.trip-card__driver')).toBe('Conduce: Lucía Cortés');
    expect(root.querySelector('app-trip-driver')).toBeNull();
    expect(root.querySelector('.trip-card__preferences')).toBeNull();
  });

  it('shows driver preferences with the remaining items in desktop and count badge in mobile', () => {
    const root = render({ ...TRIP, driver: { ...TRIP.driver, preferences: PREFERENCES } });
    const chips = [...root.querySelectorAll('.trip-card__preference')].map((chip) =>
      chip.textContent?.trim(),
    );

    expect(chips).toEqual([
      'Charlar',
      'Música suave',
      'No se fuma',
      'Mascota en transportín',
      '+1',
    ]);
  });

  it('links the row to the trip detail with a label that describes the trip', () => {
    const root = render(TRIP);
    const link = root.querySelector('ion-item.trip-card');

    expect(link?.getAttribute('href')).toBe('/tabs/search/trips/trip-1');
    const label = link?.getAttribute('aria-label') ?? '';
    // Todo lo que se ve, en frases y sin «→» (el lector decía «flecha derecha»)
    expect(
      label.startsWith(
        'Ver viaje de Lucía: de 07:40 a 08:12, de Roquetas de Mar a Campus UAL · Parking P1. ',
      ),
    ).toBe(true);
    expect(label).not.toContain('→');
    expect(label).toContain(text(root, '.trip-card__seats'));
    expect(label).toContain(text(root, '.trip-card__pickup'));
  });

  it('tells screen readers the best match and the expected delay', () => {
    const root = render({ ...TRIP, expectedDelayMin: 10 }, { isBestMatch: true });
    const label = root.querySelector('ion-item.trip-card')?.getAttribute('aria-label') ?? '';

    expect(label).toContain('Mejor coincidencia');
    expect(label).toContain('Puede salir unos 10 min tarde');
  });

  // Sin viajes en el rango: cuánto antes llega (al ir) o después sale (al volver)
  it('says how far a trip is from the range, and nothing when it is inside', () => {
    const outside = render({ ...TRIP, minutesOutsideRange: -90 });
    expect(text(outside, '.trip-card__outside')).toBe('Llega 1 h 30 min antes de tu horario');
    // También para el lector de pantalla, en el nombre del enlace
    expect(outside.querySelector('ion-item.trip-card')?.getAttribute('aria-label')).toContain(
      'Llega 1 h 30 min antes de tu horario',
    );
    TestBed.resetTestingModule();
    expect(
      text(
        render({ ...TRIP, direction: 'from-campus', minutesOutsideRange: 30 }),
        '.trip-card__outside',
      ),
    ).toBe('Sale 30 min después de tu horario');
    TestBed.resetTestingModule();
    expect(render(TRIP).querySelector('.trip-card__outside')).toBeNull();
  });

  it('marks the last seat', () => {
    const root = render({ ...TRIP, freeSeats: 1 });

    expect(text(root, '.status--pending')).toBe('Última plaza');
    expect(root.querySelector('.trip-card__seats')).toBeNull();
  });

  it('shows a trip already requested instead of its seats, also to screen readers', () => {
    const root = render({ ...TRIP, freeSeats: 1 }, { isRequested: true });

    expect(text(root, '.status--info')).toBe('Ya solicitado');
    expect(root.querySelector('.status--pending')).toBeNull();
    expect(root.querySelector('ion-item.trip-card')?.getAttribute('aria-label')).toContain(
      'Ya solicitado',
    );
  });

  it('highlights the best match only when told to', () => {
    expect(render(TRIP).querySelector('.trip-card__best')).toBeNull();
    TestBed.resetTestingModule();
    expect(text(render(TRIP, { isBestMatch: true }), '.trip-card__best')).toBe(
      'Mejor coincidencia',
    );
  });

  it('tags a trip that fits the passenger preferences only when told to', () => {
    expect(render(TRIP).querySelector('.trip-card__match')).toBeNull();
    TestBed.resetTestingModule();
    expect(text(render(TRIP, { isPreferenceMatch: true }), '.trip-card__match')).toBe(
      'Coincide con tus preferencias',
    );
  });
});
