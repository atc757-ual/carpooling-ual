import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { PermissionPromptsService } from '../../../core/services/push/permission-prompts.service';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { ApiError, NETWORK_ERROR } from '../../../core/models/api-error.model';
import { Vehicle } from '../../../core/models/driver.model';
import { CampusParking } from '../../../core/models/place.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { TravelPreferencesStore } from '../../../core/services/catalogs/travel-preferences.store';
import { DriverService } from '../../../core/services/drivers/driver.service';
import { FaqsService } from '../../../core/services/help/faqs.service';
import { LocationService } from '../../../core/services/location/location.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import {
  PublishDraft,
  PublishDraftService,
} from '../../../core/services/trips/publish-draft.service';
import { CelebrationService } from '../../../core/services/ui/celebration.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { stubIntersectionObserver } from '../../matching/trip-search.testing';
import { PublishTripPage } from './publish-trip.page';
import { toIsoDateTime } from './publish-trip.utils';
import { PlatformSettingsService } from '../../../core/services/settings/platform-settings.service';
import { weekdayOf } from '../../../shared/utils/weekdays.util';

const P1: CampusParking = {
  id: 'p1',
  name: 'Parking P1',
  location: { type: 'Point', coordinates: [-2.4045, 36.8322] },
};
const VEHICLE: Vehicle = {
  id: 'v1',
  plate: '1234BCD',

  plateCountry: 'ES',
  brand: 'Seat',
  model: 'Ibiza',
  color: 'white',
  engine: 'hybrid',
  capacity: 3,
  status: 'available',
  isDeclared: true,
};
const PLACE = {
  id: 'roq',
  name: 'Roquetas de Mar',
  locality: 'Roquetas',
  coordinates: [-2.6, 36.76] as [number, number],
};

// El primer test de la página la monta en frío (todos sus componentes): con
// la máquina cargada pasa de los 5 s por defecto
const COLD_START_TIMEOUT_MS = 15_000;

describe('PublishTripPage', () => {
  const offerPush = vi.fn().mockResolvedValue(undefined);
  let harness: RouterTestingHarness;
  let page: PublishTripPage;
  let router: Router;
  let driver: Record<string, ReturnType<typeof vi.fn>>;
  let showError: ReturnType<typeof vi.fn>;
  let celebrate: ReturnType<typeof vi.fn>;
  let listMyTripEntries: ReturnType<typeof vi.fn>;
  let draftStore: Record<'load' | 'save' | 'remove', ReturnType<typeof vi.fn>>;
  let currentUser: ReturnType<typeof signal<{ id: string; profiles: string[] } | null>>;

  async function openPage(
    url = '/publish',
    {
      vehicles = [VEHICLE],
      hasLicenseDeclared = true,
      publishingSuspendedUntil = null,
      multiDayPublishing = false,
      draft = null,
    }: {
      vehicles?: Vehicle[];
      hasLicenseDeclared?: boolean;
      publishingSuspendedUntil?: string | null;
      multiDayPublishing?: boolean;
      draft?: PublishDraft | null;
    } = {},
  ): Promise<void> {
    stubIntersectionObserver();
    draftStore = {
      load: vi.fn().mockResolvedValue(draft),
      save: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    listMyTripEntries = vi.fn().mockResolvedValue({ items: [], total: 0 });
    driver = {
      getStatus: vi.fn().mockResolvedValue({ hasLicenseDeclared }),
      getPublishingStatus: vi.fn().mockResolvedValue({
        lateCancellations: 0,
        publishingSuspendedUntil,
      }),
      listVehicles: vi.fn().mockResolvedValue(vehicles),
      acceptDeclaration: vi.fn().mockResolvedValue({ hasLicenseDeclared: true }),
      publishTrip: vi.fn().mockResolvedValue({ id: 't1', offeredSeats: 2, maxDetourMin: 10 }),
    };
    showError = vi.fn().mockResolvedValue(undefined);
    celebrate = vi.fn().mockResolvedValue(undefined);
    currentUser = signal({ id: 'user-1', profiles: ['driver'] });
    TestBed.configureTestingModule({
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        { provide: PermissionPromptsService, useValue: { offerPush } },
        provideRouter([
          {
            path: 'publish',
            component: PublishTripPage,
            data: { heading: { title: 'Publicar viaje', subtitle: 'Comparte tu recorrido.' } },
          },
        ]),
        { provide: DriverService, useValue: driver },
        { provide: PublishDraftService, useValue: draftStore },
        {
          provide: PlatformSettingsService,
          useValue: { get: vi.fn().mockResolvedValue({ multiDayPublishing }) },
        },
        { provide: TravelPreferencesStore, useValue: { format: () => ['Charlar'] } },
        {
          provide: AuthService,
          useValue: {
            currentUser,
            hasProfile: (profile: string) => currentUser()?.profiles.includes(profile) ?? false,
            refreshAccessToken: vi.fn().mockResolvedValue('t'),
          },
        },
        {
          provide: PlacesService,
          useValue: { parkings: signal([P1]), loadParkings: vi.fn().mockResolvedValue(undefined) },
        },
        {
          provide: LocationService,
          useValue: { checkPermission: () => Promise.resolve('prompt') },
        },
        { provide: CelebrationService, useValue: { celebrate } },
        { provide: FaqsService, useValue: { list: vi.fn().mockResolvedValue([]) } },
        { provide: ToastService, useValue: { showError, showSuccess: vi.fn() } },
        {
          provide: TripsService,
          useValue: {
            listMyTripEntries,
            planRoute: vi.fn().mockResolvedValue({
              tripId: 'preview',
              distanceKm: 15,
              durationMin: 18,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [-2.4045, 36.8322],
                  [-2.4637, 36.8381],
                ],
              },
              source: 'osrm',
              tripStatus: 'published',
              startedAt: null,
              estimatedArrivalAt: null,
            }),
          },
        },
      ],
    });
    harness = await RouterTestingHarness.create();
    page = await harness.navigateByUrl(url, PublishTripPage);
    router = TestBed.inject(Router);
    await harness.fixture.whenStable();
  }

  // Trayecto completo (y, si se pide, el vehículo) sin pasar por la interfaz
  function fillTrip({ withVehicle = false } = {}): void {
    page.tripForm.patchValue({
      place: PLACE,
      parking: 'p1',
      date: '2099-01-15',
      time: '07:40',
      seats: 2,
      ...(withVehicle ? { vehicleId: 'v1' } : {}),
    });
  }

  async function submit(): Promise<void> {
    await page.handleSubmit();
    await harness.fixture.whenStable();
  }

  it(
    'starts on Trayecto, with «Siguiente» waiting for the address and the parking',
    async () => {
      await openPage();

      expect(page.loadState()).toBe('ready');
      expect(page.step()).toBe(1);
      expect(page.isRouteComplete()).toBe(false);
      expect(page.departureTooSoon()).toBe(false);

      fillTrip();

      expect(page.isRouteComplete()).toBe(true);
    },
    COLD_START_TIMEOUT_MS,
  );

  it('goes back to the first step on reload and never jumps ahead by itself', async () => {
    await openPage('/publish?step=3');

    expect(router.url).toBe('/publish');
    expect(page.step()).toBe(1);

    // El origen y el vehículo se rellenan solos: sigue en el paso 1
    fillTrip({ withVehicle: true });
    expect(page.step()).toBe(1);
  });

  // El viaje a medio rellenar se guarda en el dispositivo un momento después
  // del último cambio (sin la declaración); deshecho, se borra
  it('keeps the trip half filled in as a draft on the device', async () => {
    await openPage();

    page.tripForm.controls.pickupMode.setValue('stops');
    TestBed.tick();
    await vi.waitFor(() => expect(draftStore.save).toHaveBeenCalled());
    const [saved] = draftStore.save.mock.lastCall as [PublishDraft];
    expect(saved.step).toBe(1);
    expect(saved.value['pickupMode']).toBe('stops');
    expect(saved.value).not.toHaveProperty('declaration');

    page.tripForm.controls.pickupMode.setValue('on_route');
    TestBed.tick();
    await vi.waitFor(() => expect(draftStore.remove).toHaveBeenCalled());
  });

  // Al volver (recargar, cerrar la pestaña o la app), en el paso en que se quedó
  it('restores the draft in its step and starts again on request', async () => {
    await openPage('/publish', {
      draft: {
        savedAt: new Date().toISOString(),
        step: 2,
        value: { place: PLACE, parking: 'p1', date: '2099-01-15', time: '07:40', seats: 2 },
      },
    });

    await harness.fixture.whenStable();
    expect(page.step()).toBe(2);
    expect(page.tripForm.controls.time.value).toBe('07:40');
    // «Empezar de nuevo», dentro de la frase y como botón (borra el borrador)
    const notice = harness.routeNativeElement?.querySelector('.notice--info p');
    expect(notice?.textContent).toContain('Hemos recuperado el viaje que dejaste a medias.');
    const discard = notice?.querySelector<HTMLButtonElement>('button.publish-draft__discard');
    expect(discard?.textContent?.trim()).toBe('Empezar de nuevo');

    discard?.click();
    await harness.fixture.whenStable();
    TestBed.tick();

    expect(page.step()).toBe(1);
    expect(page.tripForm.controls.place.value).toBeNull();
    expect(page.isDraftRestored()).toBe(false);
    await vi.waitFor(() => expect(draftStore.remove).toHaveBeenCalled());
  });

  it('replaces an expired draft time and returns to the first step', async () => {
    await openPage('/publish', {
      draft: {
        savedAt: '2020-01-01T00:00:00.000Z',
        step: 2,
        value: { place: PLACE, parking: 'p1', date: '2020-01-01', time: '07:40', seats: 2 },
      },
    });

    expect(page.step()).toBe(1);
    expect(page.tripForm.controls.date.value).not.toBe('2020-01-01');
    expect(page.tripForm.controls.place.value).toEqual(PLACE);
    expect(page.tripForm.controls.parking.value).toBe('p1');
    expect(page.isDraftTimeReplaced()).toBe(true);
    await page.handleDiscardDraft();
    expect(page.isDraftTimeReplaced()).toBe(false);
  });

  it('has nothing to lose once published, nor when starting another trip', async () => {
    await openPage();
    fillTrip({ withVehicle: true });
    await page.goToStep(2);
    expect(page.hasUnsavedChanges()).toBe(true);

    await page.goToStep(3);
    await submit();
    expect(page.step()).toBe(4);
    expect(page.hasUnsavedChanges()).toBe(false);

    await page.handlePublishAnother();
    await harness.fixture.whenStable();
    expect(page.step()).toBe(1);
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('moves forward with the buttons and back to the previous step by its name', async () => {
    await openPage();
    fillTrip();

    await submit();

    expect(router.url).toBe('/publish?step=2');
    expect(page.step()).toBe(2);
    expect(page.previousStep()).toEqual({ number: 1, name: 'Trayecto' });

    page.tripForm.controls.vehicleId.setValue('v1');
    await submit();

    expect(page.step()).toBe(3);
    expect(page.previousStep()).toEqual({ number: 2, name: 'Vehículo' });
  });

  it('shows «Atrás» on the left, whose name starts with what it says and tells where it goes', async () => {
    await openPage();
    fillTrip({ withVehicle: true });
    await submit();
    await submit();
    expect(page.step()).toBe(3);

    const back = (harness.fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '.publish__back',
    )!;
    expect(back.textContent?.trim()).toBe('Atrás');
    // El nombre que oye el lector empieza por el texto visible (WCAG 2.5.3)
    expect(back.getAttribute('aria-label')).toBe('Atrás, volver a Vehículo');
    expect(back.querySelector('ion-icon')?.getAttribute('aria-hidden')).toBe('true');

    back.click();
    await harness.fixture.whenStable();
    expect(page.step()).toBe(2);
  });

  it('marks the address in red instead of moving on without it', async () => {
    await openPage();

    await submit();

    expect(page.step()).toBe(1);
    expect(page.tripForm.controls.place.touched).toBe(true);
  });

  it('requires the trip to depart at least 30 minutes from now', async () => {
    await openPage();
    fillTrip();
    const departure = new Date(Date.now() + 20 * 60_000);
    const localDate = [
      departure.getFullYear(),
      String(departure.getMonth() + 1).padStart(2, '0'),
      String(departure.getDate()).padStart(2, '0'),
    ].join('-');
    const localTime = `${String(departure.getHours()).padStart(2, '0')}:${String(departure.getMinutes()).padStart(2, '0')}`;
    page.tripForm.patchValue({ date: localDate, time: localTime });

    expect(page.departureTooSoon()).toBe(true);
    await submit();

    expect(page.step()).toBe(1);
  });

  it('blocks publishing until the suspension date', async () => {
    await openPage('/publish', {
      publishingSuspendedUntil: '2099-01-20T10:00:00.000Z',
    });
    harness.fixture.detectChanges();

    expect(page.isSuspended()).toBe(true);
    expect(page.publishingSuspendedUntil()).toBe('2099-01-20T10:00:00.000Z');
    expect(harness.fixture.nativeElement.textContent).toContain(
      'No puedes publicar viajes hasta el',
    );
    expect(harness.fixture.nativeElement.querySelector('app-step-indicator')).not.toBeNull();
    const nextButton = harness.fixture.nativeElement.querySelector(
      'ion-button[type="submit"]',
    ) as HTMLButtonElement | null;
    expect(nextButton?.disabled || nextButton?.getAttribute('disabled')).toBeTruthy();

    await page.handleSubmit();
    expect(page.step()).toBe(1);
  });

  // Hacia el campus se elige la llegada; la salida, aproximada, antes
  it('reviews the trip with the approximate departure and what passengers save', async () => {
    await openPage();
    fillTrip({ withVehicle: true });

    expect(page.stops()?.[1]).toEqual(
      expect.objectContaining({ name: 'Campus UAL', detail: 'Parking P1', time: '07:40' }),
    );
    expect(page.stops()?.[0].time).toBe(page.estimatedDepartureTime());
    expect(page.stops()?.[0].time).not.toBe('07:40');
    expect(page.impact()?.seats).toBe(2);
    expect(page.dateLabel()).toContain('15');
    expect(page.myPreferences()).toEqual(['Charlar']);
  });

  // Mientras publica, «Publicar viaje» no se desactiva (el lector decía «no
  // disponible»): se marca como ocupado y el segundo envío no hace nada
  it('keeps «Publicar viaje» busy, not disabled, and publishes once', async () => {
    await openPage();
    fillTrip({ withVehicle: true });
    await page.goToStep(2);
    await page.goToStep(3);
    let finish = (): void => undefined;
    driver['publishTrip'].mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ id: 't1', offeredSeats: 2, maxDetourMin: 10 });
      }),
    );

    const first = page.handleSubmit();
    await vi.waitFor(() => expect(page.isSaving()).toBe(true));
    harness.fixture.detectChanges();
    const button = harness.routeNativeElement?.querySelector('ion-button.publish__next');
    expect(button?.getAttribute('aria-busy')).toBe('true');
    expect(button?.hasAttribute('disabled')).toBe(false);

    await page.handleSubmit();
    finish();
    await first;

    expect(driver['publishTrip']).toHaveBeenCalledTimes(1);
  });

  it('needs the declaration the first time, publishes and celebrates in step 4', async () => {
    await openPage('/publish', { hasLicenseDeclared: false });
    fillTrip({ withVehicle: true });
    await page.goToStep(2);
    await page.goToStep(3);

    expect(page.needsDeclaration()).toBe(true);

    page.tripForm.controls.declaration.setValue(true);
    await submit();

    expect(driver['acceptDeclaration']).toHaveBeenCalled();
    expect(offerPush).toHaveBeenCalledWith('publish');
    expect(driver['publishTrip']).toHaveBeenCalledWith(
      expect.objectContaining({
        vehicleId: 'v1',
        offeredSeats: 2,
        originName: 'Roquetas de Mar',
        arrivalAt: expect.any(String),
        // Sin tocar el interruptor, el conductor acepta a mano
        autoAccept: false,
      }),
    );
    expect(page.step()).toBe(4);
    expect(page.previousStep()).toBeNull();
    expect(celebrate).toHaveBeenCalled();
  });

  it('picks up at stops: needs one to go on and publishes them', async () => {
    await openPage('/publish');
    fillTrip({ withVehicle: true });
    page.tripForm.patchValue({ pickupMode: 'stops' });

    expect(page.isMissingStops()).toBe(true);
    await submit();
    expect(page.step()).toBe(1);

    page.tripForm.patchValue({ stops: [{ ...PLACE, id: 's1', name: 'Av. Cabo de Gata' }] });
    expect(page.isMissingStops()).toBe(false);
    expect(page.pickupSummary()).toBe('Recoges en 1 parada: Av. Cabo de Gata');
    await page.goToStep(2);
    await page.goToStep(3);
    await submit();

    expect(driver['publishTrip']).toHaveBeenCalledWith(
      expect.objectContaining({
        pickupMode: 'stops',
        stops: [
          { name: 'Av. Cabo de Gata', location: { type: 'Point', coordinates: PLACE.coordinates } },
        ],
      }),
    );
  });

  it('publishes the return trip too: after arriving, with the outbound seats', async () => {
    await openPage('/publish');
    fillTrip({ withVehicle: true });
    expect(page.tripForm.controls.returnTime.value).toBe('13:40');
    expect(page.tripForm.controls.returnSeats.value).toBe(2);
    page.tripForm.patchValue({ hasReturn: true });
    page.tripForm.controls.returnTime.markAsDirty();
    page.tripForm.patchValue({ returnTime: '07:00' });

    expect(page.isReturnTooEarly()).toBe(true);
    await submit();
    expect(page.step()).toBe(1);

    page.tripForm.patchValue({ returnTime: '15:00' });
    expect(page.returnSummary()).toBe('Sales del campus a las 15:00 · 2 plazas');
    await page.goToStep(2);
    await page.goToStep(3);
    await submit();

    expect(driver['publishTrip']).toHaveBeenCalledWith(
      expect.objectContaining({
        returnTrip: { departureAt: toIsoDateTime('2099-01-15', '15:00'), offeredSeats: 2 },
      }),
    );
  });

  it('publishes the same trip on other days when the admin allows it', async () => {
    await openPage('/publish', { multiDayPublishing: true });
    await harness.fixture.whenStable();
    fillTrip({ withVehicle: true });
    expect(page.canRepeat()).toBe(true);
    const weekday = weekdayOf('2099-01-15');
    page.tripForm.patchValue({
      isRepeating: true,
      repeatWeekdays: [weekday],
      repeatUntil: '2099-01-29',
    });

    expect(page.repeatDates()).toEqual(['2099-01-22', '2099-01-29']);
    expect(page.publishTripCount()).toBe(3);
    // Con la vuelta de cada día, el doble
    page.tripForm.patchValue({ hasReturn: true, returnTime: '15:00' });
    expect(page.publishTripCount()).toBe(6);
    page.tripForm.patchValue({ hasReturn: false });
    expect(page.repeatSummary()).toBe('22 ene y 29 ene (jueves)');
    driver['publishTrip'].mockResolvedValue({
      id: 't1',
      offeredSeats: 2,
      maxDetourMin: 10,
      repeatedTrips: [{}, {}],
    });
    await page.goToStep(2);
    await page.goToStep(3);
    await submit();

    expect(driver['publishTrip']).toHaveBeenCalledWith(
      expect.objectContaining({ repeatDates: ['2099-01-22', '2099-01-29'] }),
    );
    expect(TestBed.inject(ToastService).showSuccess).toHaveBeenCalledWith(
      'Hemos publicado 3 viajes.',
    );
  });

  it('does not repeat while the admin keeps it off, nor without any day', async () => {
    await openPage('/publish');
    fillTrip({ withVehicle: true });
    page.tripForm.patchValue({ isRepeating: true, repeatWeekdays: [1], repeatUntil: '2099-01-29' });
    expect(page.canRepeat()).toBe(false);
    expect(page.repeatDates()).toEqual([]);
    expect(page.isRepeatEmpty()).toBe(false);
  });

  it('says which day could not be published', async () => {
    await openPage('/publish', { multiDayPublishing: true });
    await harness.fixture.whenStable();
    driver['publishTrip'].mockRejectedValue(
      new ApiError('REPEAT_DATE_REJECTED', 409, {
        message: 'Repeat date 2099-01-22 (TRIP_OVERLAPS): overlaps',
      }),
    );
    fillTrip({ withVehicle: true });
    page.tripForm.patchValue({
      isRepeating: true,
      repeatWeekdays: [weekdayOf('2099-01-15')],
      repeatUntil: '2099-01-22',
    });
    await page.goToStep(2);
    await page.goToStep(3);
    await submit();

    expect(showError).toHaveBeenCalledWith(expect.stringContaining('22 ene'));
  });

  it('publishes no return trip from the campus', async () => {
    await openPage('/publish');
    fillTrip({ withVehicle: true });
    page.tripForm.patchValue({ hasReturn: true, isToCampus: false });

    expect(page.hasReturnTrip()).toBe(false);
    expect(page.returnSummary()).toBeNull();
    await page.goToStep(2);
    await page.goToStep(3);
    await submit();
    expect(driver['publishTrip']).toHaveBeenCalledWith(
      expect.not.objectContaining({ returnTrip: expect.anything() }),
    );
  });

  it('sums up how it picks up on the route, and nothing from the campus', async () => {
    await openPage('/publish');
    fillTrip();
    page.tripForm.patchValue({ maxDetourM: 500 });
    expect(page.pickupSummary()).toBe('Recoges en el camino, a 500 m de tu ruta como mucho');

    page.tripForm.patchValue({ isToCampus: false, pickupMode: 'stops' });
    expect(page.pickupSummary()).toBeNull();
    expect(page.isMissingStops()).toBe(false);
  });

  it('shows the published stops with the time the backend gave', async () => {
    await openPage('/publish');
    page.published.set({
      id: 't1',
      departureAt: '2099-01-15T07:00:00',
      offeredSeats: 2,
      maxDetourMin: 10,
      pickupMode: 'stops',
      maxDetourM: null,
      stops: [
        {
          id: 's1',
          position: 0,
          name: 'Av. Cabo de Gata',
          location: { type: 'Point', coordinates: [-2.44, 36.83] },
          estimatedAt: '2099-01-15T07:12:00',
        },
      ],
    });

    expect(page.publishedStops()).toEqual([
      expect.objectContaining({ name: 'Av. Cabo de Gata', time: '07:12' }),
    ]);
  });

  it('shows the API error and stays in the review', async () => {
    await openPage();
    driver['publishTrip'].mockRejectedValue(new Error('down'));
    fillTrip({ withVehicle: true });
    await page.goToStep(2);
    await page.goToStep(3);

    await submit();

    expect(showError).toHaveBeenCalled();
    expect(page.step()).toBe(3);
    expect(page.isSaving()).toBe(false);
  });

  it('publishes another trip from the first step', async () => {
    await openPage();
    fillTrip({ withVehicle: true });
    await page.goToStep(2);
    await page.goToStep(3);
    await submit();

    await page.handlePublishAnother();
    await harness.fixture.whenStable();

    expect(page.published()).toBeNull();
    expect(page.step()).toBe(1);
    expect(page.tripForm.controls.place.value).toEqual(PLACE);
  });

  it('offers to retry when the vehicles cannot be loaded', async () => {
    await openPage();
    driver['listVehicles'].mockRejectedValue(new ApiError(NETWORK_ERROR, 0));

    await page.loadVehicles();

    expect(page.vehiclesState()).toBe('error');
  });

  // Ionic avisa también al entrar por primera vez: el refresco es la segunda
  async function comeBackToTab(): Promise<void> {
    page.ionViewWillEnter();
    page.ionViewWillEnter();
    await harness.fixture.whenStable();
  }

  it('shows the car registered in Mi perfil when coming back to the tab', async () => {
    await openPage();
    const auth = TestBed.inject(AuthService) as unknown as {
      hasProfile: (profile: string) => boolean;
    };
    auth.hasProfile = (profile) => profile !== 'driver';
    await page.load();
    fillTrip();
    await page.goToStep(2);
    expect(page.vehicles()).toEqual([]);

    auth.hasProfile = () => true;
    await comeBackToTab();

    expect(page.vehicles()).toEqual([VEHICLE]);
    expect(page.hasDeclared()).toBe(true);
  });

  it('refreshes the cars without the loading state and replaces a deleted one', async () => {
    await openPage();
    fillTrip();
    await page.goToStep(2);
    page.tripForm.controls.vehicleId.setValue('v1');
    const otherCars = [
      { ...VEHICLE, id: 'v2' },
      { ...VEHICLE, id: 'v3' },
    ];
    driver['listVehicles'].mockResolvedValueOnce(otherCars);

    page.ionViewWillEnter();
    page.ionViewWillEnter();
    expect(page.loadState()).toBe('ready');
    expect(page.vehiclesState()).toBe('ready');
    // La recarga no la sigue la estabilidad de Angular: se espera a los coches
    await vi.waitFor(() => expect(page.vehicles()).toEqual(otherCars));
    // El efecto del selector elige el primero al actualizarse la vista
    await vi.waitFor(() => {
      TestBed.tick();
      expect(page.tripForm.controls.vehicleId.value).toBe('v2');
    });
  });

  it('keeps the cars it had when refreshing them fails', async () => {
    await openPage();
    fillTrip();
    await page.goToStep(2);
    driver['listVehicles'].mockRejectedValueOnce(new ApiError(NETWORK_ERROR, 0));

    await comeBackToTab();

    expect(page.vehicles()).toEqual([VEHICLE]);
    expect(page.vehiclesState()).toBe('ready');
  });

  it('asks for nothing without the driver profile: step 2 starts by registering the car', async () => {
    await openPage();
    const auth = TestBed.inject(AuthService) as unknown as {
      hasProfile: (profile: string) => boolean;
    };
    auth.hasProfile = (profile) => profile !== 'driver';
    driver['getStatus'].mockClear();

    await page.load();

    expect(driver['getStatus']).not.toHaveBeenCalled();
    expect(page.vehicles()).toEqual([]);
    expect(page.loadState()).toBe('ready');
  });

  it('clears the previous account vehicle when a passenger signs in', async () => {
    await openPage();
    fillTrip();
    await page.goToStep(2);

    expect(page.vehicles()).toEqual([VEHICLE]);
    page.tripForm.controls.vehicleId.setValue('v1');
    expect(page.tripForm.controls.vehicleId.value).toBe('v1');

    currentUser.set({ id: 'user-2', profiles: ['passenger'] });
    harness.fixture.detectChanges();
    await harness.fixture.whenStable();

    expect(page.vehicles()).toEqual([]);
    expect(page.tripForm.controls.vehicleId.value).toBe('');
    expect(page.tripForm.controls.place.value).toBeNull();
    expect(page.tripForm.controls.parking.value).toBe('');
    expect(page.vehiclesState()).toBe('ready');
    expect(driver['listVehicles']).toHaveBeenCalledTimes(1);
  });

  // Cambia de cuenta y deja que el efecto reinicie la pantalla
  async function switchAccount(user: { id: string; profiles: string[] } | null): Promise<void> {
    currentUser.set(user);
    harness.fixture.detectChanges();
    await harness.fixture.whenStable();
  }

  it('resets the screen without loading anything when the session closes', async () => {
    await openPage();
    fillTrip();

    await switchAccount(null);

    expect(page.loadState()).toBe('ready');
    expect(page.tripForm.controls.place.value).toBeNull();
    expect(driver['getStatus']).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['vehicles', (late: Promise<never>) => driver['listVehicles'].mockReturnValueOnce(late)],
    ['driver status', (late: Promise<never>) => driver['getStatus'].mockReturnValueOnce(late)],
  ])('ignores the %s of the previous account that arrive late', async (_name, delay) => {
    await openPage();
    let failLate: (error: ApiError) => void = () => undefined;
    delay(
      new Promise<never>((_resolve, reject) => {
        failLate = reject;
      }),
    );
    fillTrip();
    // Pide lo retrasado (los vehículos en el paso 2, el estado al cambiar de cuenta)
    await page.goToStep(2);
    await switchAccount({ id: 'user-2', profiles: ['driver'] });
    await switchAccount({ id: 'user-3', profiles: ['driver'] });

    failLate(new ApiError(NETWORK_ERROR, 0));
    await harness.fixture.whenStable();

    expect(page.loadState()).toBe('ready');
    expect(page.vehiclesState()).not.toBe('error');
  });

  it('keeps the driver status of the current account when an old one arrives', async () => {
    await openPage();
    let answerLate: (status: { hasLicenseDeclared: boolean }) => void = () => undefined;
    driver['getStatus'].mockReturnValueOnce(
      new Promise((resolve) => {
        answerLate = resolve;
      }),
    );
    await switchAccount({ id: 'user-2', profiles: ['driver'] });
    await switchAccount({ id: 'user-3', profiles: ['driver'] });

    answerLate({ hasLicenseDeclared: false });
    await harness.fixture.whenStable();

    expect(page.hasDeclared()).toBe(true);
  });

  it('ignores the parkings of a previous passenger account that arrive late', async () => {
    await openPage();
    let finishLate: () => void = () => undefined;
    vi.mocked(TestBed.inject(PlacesService).loadParkings).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishLate = resolve;
      }),
    );
    await switchAccount({ id: 'user-2', profiles: ['passenger'] });
    await switchAccount({ id: 'user-3', profiles: ['driver'] });

    finishLate();
    await harness.fixture.whenStable();

    expect(page.hasDeclared()).toBe(true);
  });

  it('has no vehicles to list for a passenger', async () => {
    await openPage();
    await switchAccount({ id: 'user-2', profiles: ['passenger'] });

    await page.loadVehicles();

    expect(page.vehicles()).toEqual([]);
    expect(page.vehiclesState()).toBe('ready');
  });

  it('retries on step 2 and shows the error if the status fails again', async () => {
    await openPage();
    fillTrip();
    await page.goToStep(2);
    driver['getStatus'].mockRejectedValueOnce(new ApiError(NETWORK_ERROR, 0));

    await page.load();
    expect(page.loadState()).toBe('error');

    await page.load();
    expect(page.loadState()).toBe('ready');
  });

  it('plans the route and updates the preview route on step 3', async () => {
    await openPage();
    fillTrip({ withVehicle: true });
    await harness.fixture.whenStable();

    expect(page.previewRoute()).not.toBeNull();
    expect(page.previewRoute()?.source).toBe('osrm');
  });

  it('falls back to straight line when planRoute fails', async () => {
    await openPage();
    const tripsService = TestBed.inject(TripsService);
    vi.spyOn(tripsService, 'planRoute').mockRejectedValueOnce(new ApiError(NETWORK_ERROR, 0));

    fillTrip({ withVehicle: true });
    await harness.fixture.whenStable();

    expect(page.previewRoute()).not.toBeNull();
    expect(page.previewRoute()?.source).toBe('estimated');
  });
});
