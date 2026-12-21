import { initAppTranslations, provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { TripMatch } from '../../../core/models/trip-match.model';
import { TripResult } from '../../../core/models/trip-result.model';
import { TripSearch } from '../../../core/models/trip-search.model';
import { SeatRequestsService } from '../../../core/services/requests/seat-requests.service';
import { LocationService } from '../../../core/services/location/location.service';
import { MatchingService } from '../../../core/services/matching/matching.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { AvatarsService } from '../../../core/services/users/avatars.service';
import {
  PARKING_P1,
  PLACES_SERVICE_STUB,
  ROQUETAS,
  stubIntersectionObserver,
} from '../trip-search.testing';
import { TravelPreferencesStore } from '../../../core/services/catalogs/travel-preferences.store';
import { TripSearchStateService } from '../trip-search-state.service';
import { describeResults, SearchResultsPage } from './search-results.page';

const SEARCH: TripSearch = {
  place: ROQUETAS,
  parking: PARKING_P1,
  direction: 'to-campus',
  date: '2026-10-27',
  time: '08:00',
  margin: 20,
  seats: 1,
};

const MATCH: TripMatch = {
  id: 't1',
  driver: {
    id: 'd1',
    name: 'Lucía Cortés',
    avatarKey: 'sun',
    tripCount: 0,
    rating: null,
  },
  departureAt: '2026-10-27T06:30:00.000Z',
  arrivalAt: '2026-10-27T07:02:00.000Z',
  availableSeats: 2,
  offeredSeats: 3,
  detourMin: 3,
  pickupAt: null,
  stop: null,
  timeDifferenceMin: -2,
  score: 0.9,
  expectedDelayMin: null,
  vehicle: { brand: 'Seat', model: 'Ibiza', color: 'white' },
};

const EARLIER_MATCH: TripMatch = {
  ...MATCH,
  id: 'earlier',
  departureAt: '2026-10-27T06:20:00.000Z',
  arrivalAt: '2026-10-27T06:58:00.000Z',
  detourMin: 10,
};

const LOWER_DETOUR_MATCH: TripMatch = {
  ...MATCH,
  id: 'lower-detour',
  departureAt: '2026-10-27T06:35:00.000Z',
  arrivalAt: '2026-10-27T07:10:00.000Z',
  detourMin: 1,
};

describe('describeResults', () => {
  beforeEach(() => initAppTranslations());

  const at = (arrivalTime: string, departureTime = '07:00') =>
    ({ arrivalTime, departureTime }) as TripResult;

  it('says when a single trip arrives', () => {
    expect(describeResults([at('08:45')], 'to-campus')).toBe('1 viaje llega a destino a las 08:45');
  });

  it('gives the window of several trips, whatever their order', () => {
    expect(describeResults([at('09:15'), at('08:45'), at('09:00')], 'to-campus')).toBe(
      '3 viajes llegan a destino entre 08:45 y 09:15',
    );
  });

  it('gives a single time when they all arrive at once', () => {
    expect(describeResults([at('08:45'), at('08:45')], 'to-campus')).toBe(
      '2 viajes llegan a destino a las 08:45',
    );
  });

  it('talks about leaving, with the departure time, when coming back from the campus', () => {
    expect(describeResults([at('15:30', '15:00')], 'from-campus')).toBe('1 viaje sale a las 15:00');
    expect(describeResults([at('15:30', '15:00'), at('16:00', '15:20')], 'from-campus')).toBe(
      '2 viajes salen entre 15:00 y 15:20',
    );
  });
});

describe('SearchResultsPage', () => {
  let searchState: TripSearchStateService;
  let search: ReturnType<typeof vi.fn>;
  let listMine: ReturnType<typeof vi.fn>;
  // Tras la cancelación del conductor: las opciones de su solicitud
  let relocationOptions: ReturnType<typeof vi.fn>;

  async function setUp(
    current: TripSearch | null,
    // Se crea al llamar a la API (una promesa rechazada creada antes quedaría
    // sin capturar)
    matches: () => Promise<TripMatch[]> = () => Promise.resolve([MATCH]),
    requests: () => Promise<unknown[]> = () => Promise.resolve([]),
  ): Promise<ComponentFixture<SearchResultsPage>> {
    sessionStorage.clear();
    stubIntersectionObserver();
    search = vi.fn().mockImplementation(matches);
    listMine = vi.fn().mockImplementation(requests);
    TestBed.configureTestingModule({
      imports: [SearchResultsPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: AvatarsService, useValue: { getGraphic: () => Promise.resolve(null) } },
        { provide: TravelPreferencesStore, useValue: { format: () => [] } },
        { provide: PlacesService, useValue: PLACES_SERVICE_STUB },
        { provide: MatchingService, useValue: { search } },
        { provide: SeatRequestsService, useValue: { listMine, relocationOptions } },
        {
          provide: LocationService,
          useValue: { checkPermission: () => Promise.resolve('prompt') },
        },
      ],
    });
    searchState = TestBed.inject(TripSearchStateService);
    if (current) {
      searchState.set(current);
    }
    const fixture = TestBed.createComponent(SearchResultsPage);
    await fixture.whenStable();
    return fixture;
  }

  it('searches and shows the compatible trips with the search summary', async () => {
    const fixture = await setUp(SEARCH);
    const page = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;

    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ parkingId: 'p1', direction: 'to-campus', marginMin: 20, seats: 1 }),
    );
    expect(root.querySelector('app-trip-result-card')?.textContent).toContain('Lucía Cortés');
    expect(root.querySelector('.search-results__count')?.textContent).toContain(
      '1 viaje encontrado',
    );
    expect(root.querySelector('.search-results__count')?.textContent).toContain(
      'llega a destino a las',
    );
    expect(root.querySelector('ion-select')).not.toBeNull();
    expect(root.textContent).not.toContain('Horas estimadas según tu ruta.');
    expect(searchState.results().map(({ id }) => id)).toEqual(['t1']);
    expect(page.stops().map(({ name }) => name)).toEqual([ROQUETAS.name, 'Campus UAL']);
    expect(page.details()).toContain('llegada 08:00 ± 20 min · 1 plaza');
  });

  it('tells the screen reader what was found, once the page has entered', async () => {
    const fixture = await setUp(SEARCH);
    const announcement = (): string | undefined =>
      (fixture.nativeElement as HTMLElement)
        .querySelector('.search-results__announcement')
        ?.textContent?.trim();
    expect(announcement()).toBe('');

    fixture.componentInstance.ionViewDidEnter();
    await vi.waitFor(() => expect(announcement()).toMatch(/^1 viaje llega a destino a las/));

    fixture.componentInstance.handlePreferenceToggle('pets');
    await fixture.whenStable();
    expect(announcement()).toBe(fixture.componentInstance.resultsCountLabel());

    fixture.componentInstance.ionViewWillLeave();
    await fixture.whenStable();
    expect(announcement()).toBe('');
  });

  it('tells the screen reader when there are no trips', async () => {
    const fixture = await setUp(SEARCH, () => Promise.resolve([]));

    fixture.componentInstance.ionViewDidEnter();

    await vi.waitFor(() =>
      expect(fixture.componentInstance.announcement()).toBe('Aún no hay viajes para esa hora'),
    );
  });

  it('sorts by best match (detour) by default and by arrival on request', async () => {
    const fixture = await setUp(SEARCH, () =>
      Promise.resolve([MATCH, LOWER_DETOUR_MATCH, EARLIER_MATCH]),
    );
    const page = fixture.componentInstance;

    expect(page.sortedTrips().map(({ id }) => id)).toEqual(['lower-detour', 't1', 'earlier']);

    page.handleSortChange('arrival');

    expect(page.sortedTrips().map(({ id }) => id)).toEqual(['earlier', 't1', 'lower-detour']);
  });

  it('filters by the driver preferences, says when none is left and clears them', async () => {
    const quiet = {
      ...MATCH,
      id: 'quiet',
      driver: {
        ...MATCH.driver,
        preferences: { conversation: 'quiet', music: null, smoking: 'no', pets: null },
      },
    } as TripMatch;
    const fixture = await setUp(SEARCH, () => Promise.resolve([MATCH, quiet]));
    const page = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;

    page.handlePreferenceToggle('no_smoking');
    expect(page.sortedTrips().map(({ id }) => id)).toEqual(['quiet']);
    expect(page.isPreferenceMatch(page.sortedTrips()[0])).toBe(false);

    page.handlePreferenceToggle('pets');
    fixture.detectChanges();
    expect(page.sortedTrips()).toEqual([]);
    expect(root.textContent).toContain('Ningún viaje con esos filtros');

    page.handlePreferenceToggle('pets');
    expect(page.sortedTrips()).toHaveLength(1);

    page.clearPreferenceFilters();
    expect(page.hasFilters()).toBe(false);
    expect(page.sortedTrips()).toHaveLength(2);
  });

  it('ignores an unknown sort order', async () => {
    const page = (await setUp(SEARCH)).componentInstance;

    page.handleSortChange('other');

    expect(page.sortOrder()).toBe('detour');
  });

  it('marks the trips with a live request, not the ones that ended', async () => {
    const fixture = await setUp(
      SEARCH,
      () => Promise.resolve([MATCH, EARLIER_MATCH, LOWER_DETOUR_MATCH]),
      () =>
        Promise.resolve([
          { trip: { id: 't1' }, status: 'pending' },
          { trip: { id: 'earlier' }, status: 'accepted' },
          { trip: { id: 'lower-detour' }, status: 'cancelled' },
        ]),
    );

    expect([...fixture.componentInstance.requestedTripIds()]).toEqual(['t1', 'earlier']);
  });

  it('still shows the results if the requests cannot be loaded', async () => {
    const fixture = await setUp(
      SEARCH,
      () => Promise.resolve([MATCH]),
      () => Promise.reject(new Error('down')),
    );
    const root = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.requestedTripIds().size).toBe(0);
    expect(root.querySelector('app-trip-result-card')).not.toBeNull();
  });

  it('loads the requests again when coming back to the page', async () => {
    const fixture = await setUp(SEARCH);
    expect(listMine).toHaveBeenCalledTimes(1);

    fixture.componentInstance.ionViewWillEnter();
    await fixture.whenStable();

    expect(listMine).toHaveBeenCalledTimes(2);
  });

  it('highlights the most compatible trip, the first of the API', async () => {
    const page = (await setUp(SEARCH, () => Promise.resolve([LOWER_DETOUR_MATCH, MATCH])))
      .componentInstance;

    expect(page.bestTripId()).toBe('lower-detour');
  });

  it('highlights the single trip as best match', async () => {
    const page = (await setUp(SEARCH)).componentInstance;

    expect(page.bestTripId()).toBe('t1');
  });

  it('reverses the route when coming back from the campus', async () => {
    const page = (await setUp({ ...SEARCH, direction: 'from-campus', seats: 2 })).componentInstance;

    expect(page.stops().map(({ name }) => name)).toEqual(['Campus UAL', ROQUETAS.name]);
    expect(page.details()).toContain('salida 08:00 ± 20 min · 2 plazas');
  });

  // Con rango de horas: se pide el rango, se ordena por cercanía (el orden de
  // la API) y no se ofrece ampliar el margen ±
  it('searches a time range and keeps the API order, closest first', async () => {
    const fixture = await setUp({ ...SEARCH, range: 30 }, () =>
      Promise.resolve([MATCH, LOWER_DETOUR_MATCH, EARLIER_MATCH]),
    );
    const page = fixture.componentInstance;

    expect(search).toHaveBeenCalledWith(expect.objectContaining({ rangeMin: 30 }));
    expect(page.sortOrder()).toBe('closest');
    expect(page.sortedTrips().map(({ id }) => id)).toEqual(['t1', 'lower-detour', 'earlier']);
    expect(page.rangeTimes()).toEqual({ from: '07:30', to: '08:00' });
    expect(page.widerMargin()).toBeNull();
    expect(page.bestTripId()).toBe('t1');
  });

  // Nada en el rango: lo dice y enseña los más cercanos, sin «Mejor coincidencia»
  it('says when nothing is in the range and shows the closest ones', async () => {
    const fixture = await setUp({ ...SEARCH, range: 30 }, () =>
      Promise.resolve([{ ...MATCH, minutesOutsideRange: -45 }]),
    );
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const notice = root.querySelector('.search-results__outside')?.textContent ?? '';

    expect(fixture.componentInstance.isOutsideRange()).toBe(true);
    expect(notice).toContain('No hay viajes que lleguen entre las 07:30 y las 08:00.');
    expect(notice).toContain('Estos son los más cercanos:');
    expect(fixture.componentInstance.bestTripId()).toBeNull();
  });

  it('says there are no trips yet and widens the margin', async () => {
    const fixture = await setUp({ ...SEARCH, margin: 10 }, () => Promise.resolve([]));
    const root = fixture.nativeElement as HTMLElement;

    expect(root.textContent).toContain('Aún no hay viajes para esa hora');
    expect(root.textContent).toContain('Ampliar margen a ± 15 min');

    fixture.componentInstance.handleWidenMargin();
    await fixture.whenStable();

    expect(searchState.search()?.margin).toBe(15);
    expect(search).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.widerMargin()).toBe(20);
  });

  it('opens the form to change the search when there are no trips', async () => {
    const fixture = await setUp(SEARCH, () => Promise.resolve([]));
    const root = fixture.nativeElement as HTMLElement;
    const button = [...root.querySelectorAll<HTMLElement>('ion-button')].find((element) =>
      element.textContent?.includes('Cambiar la búsqueda'),
    );

    button?.click();

    expect(fixture.componentInstance.isEditing()).toBe(true);
  });

  it('shows the error and searches again', async () => {
    const fixture = await setUp(SEARCH, () => Promise.reject(new Error('down')));
    const root = fixture.nativeElement as HTMLElement;

    expect(root.textContent).toContain('No hemos podido buscar viajes');

    search.mockResolvedValue([MATCH]);
    fixture.componentInstance.handleRetry();
    await fixture.whenStable();

    expect(root.querySelector('app-trip-result-card')).not.toBeNull();
  });

  it('invites to search when there is no search', async () => {
    const fixture = await setUp(null);
    const root = fixture.nativeElement as HTMLElement;

    expect(search).not.toHaveBeenCalled();
    expect(fixture.componentInstance.stops()).toEqual([]);
    expect(fixture.componentInstance.details()).toBe('');
    expect(root.textContent).toContain('Aún no has buscado ningún viaje');
  });

  it('opens the window to edit the search', async () => {
    const page = (await setUp(SEARCH)).componentInstance;

    page.isEditing.set(true);

    expect(page.isEditing()).toBe(true);
  });

  describe('after the driver cancels (relocation)', () => {
    const RELOCATION: TripSearch = { ...SEARCH, relocationRequestId: 'r1' };
    const EXACT: TripMatch = { ...MATCH, id: 'exact' };
    const ON_TIME: TripMatch = { ...MATCH, id: 'on-time' };
    const LATER: TripMatch = { ...MATCH, id: 'later' };

    async function setUpOptions(options: {
      exactMatch: TripMatch | null;
      matches: TripMatch[];
      sameDayMatches: TripMatch[];
    }): Promise<ComponentFixture<SearchResultsPage>> {
      relocationOptions = vi.fn().mockResolvedValue(options);
      const fixture = await setUp(RELOCATION);
      fixture.detectChanges();
      return fixture;
    }

    const idsOf = (trips: TripResult[]) => trips.map(({ id }) => id);

    it('highlights the exact match on top and puts the rest of the trips below', async () => {
      const fixture = await setUpOptions({
        exactMatch: EXACT,
        matches: [ON_TIME],
        sameDayMatches: [LATER],
      });
      const page = fixture.componentInstance;
      const root = fixture.nativeElement as HTMLElement;

      expect(relocationOptions).toHaveBeenCalledWith('r1');
      expect(search).not.toHaveBeenCalled();
      expect(page.relocationOutcome()).toBe('exact');
      expect(page.exactTrip()?.id).toBe('exact');
      expect(idsOf(page.trips())).toEqual(['on-time', 'later']);
      expect(page.bestTripId()).toBeNull();
      expect(root.querySelector('.search-results__exact .notice--success')?.textContent).toContain(
        'Este viaje encaja al 100 %',
      );
      expect(root.textContent).toContain('Otros viajes de ese día por tu ruta');
      // El detalle de cualquiera de ellos se abre desde aquí
      expect(idsOf([...searchState.results()])).toEqual(['exact', 'on-time', 'later']);
    });

    it('without an exact match, shows the ones on time on top and the rest of the day below', async () => {
      const fixture = await setUpOptions({
        exactMatch: null,
        matches: [ON_TIME],
        sameDayMatches: [LATER],
      });
      const page = fixture.componentInstance;
      const root = fixture.nativeElement as HTMLElement;

      expect(page.relocationOutcome()).toBe('onTime');
      expect(idsOf(page.priorityTrips())).toEqual(['on-time']);
      expect(idsOf(page.trips())).toEqual(['later']);
      expect(root.querySelector('.search-results__exact .notice--info')?.textContent).toContain(
        'Ninguno encaja al 100 %',
      );
    });

    it('with none on time, says so and still shows the rest of the day', async () => {
      const fixture = await setUpOptions({
        exactMatch: null,
        matches: [],
        sameDayMatches: [LATER],
      });
      const root = fixture.nativeElement as HTMLElement;

      expect(fixture.componentInstance.relocationOutcome()).toBe('none');
      // Solo el aviso, sin una tarjeta que se vería vacía
      expect(root.querySelector('.search-results__exact')).toBeNull();
      expect(root.querySelector('.notice--warning')?.textContent).toContain(
        'no hay ninguno a tu hora',
      );
      expect(root.querySelectorAll('.search-results__panel app-trip-result-card')).toHaveLength(1);
    });

    it('with nothing that day, offers to change the search instead of the empty state', async () => {
      const fixture = await setUpOptions({ exactMatch: null, matches: [], sameDayMatches: [] });
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('app-empty-state')).toBeNull();
      expect(root.querySelector('.search-results__panel')).toBeNull();
      expect(root.querySelector('.search-results__exact ion-button')?.textContent).toContain(
        'Cambiar',
      );
    });

    it('a wider margin goes back to a normal search', async () => {
      const fixture = await setUpOptions({ exactMatch: null, matches: [], sameDayMatches: [] });
      searchState.set({ ...RELOCATION, margin: 15 });

      fixture.componentInstance.handleWidenMargin();

      expect(searchState.search()).toEqual({ ...SEARCH, margin: 20 });
    });
  });
});
