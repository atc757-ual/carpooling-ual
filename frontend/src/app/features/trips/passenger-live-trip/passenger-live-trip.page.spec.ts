import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { ApiError } from '../../../core/models/api-error.model';
import { Trip } from '../../../core/models/driver.model';
import { SeatRequest } from '../../../core/models/seat-request.model';
import { provideCatalogsForTests } from '../../../core/services/catalogs/catalogs.testing';
import { ChatService } from '../../../core/services/chat/chat.service';
import { LocationService } from '../../../core/services/location/location.service';
import { SeatRequestsService } from '../../../core/services/requests/seat-requests.service';
import { TrackingService } from '../../../core/services/tracking/tracking.service';
import { TripCallService } from '../../../core/services/trips/trip-call.service';
import { TripLiveShareService } from '../../../core/services/trips/trip-live-share.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { GivenReview, TripReviewsService } from '../../../core/services/users/trip-reviews.service';
import {
  LIVE_TRIP_MAP_RENDERER_FACTORY,
  LOAD_LEAFLET,
} from '../passenger-requests/live-trip-map/live-trip-map-runtime';
import { DESKTOP_MEDIA_QUERY } from '../../../shared/utils/desktop-query.util';
import { PassengerLiveTripPage, ridePhase } from './passenger-live-trip.page';

const TRIP = {
  id: 't1',
  status: 'in_progress',
  departureAt: '2099-01-15T06:40:00.000Z',
  offeredSeats: 3,
  availableSeats: 2,
  origin: { type: 'Point', coordinates: [-2.6146, 36.7642] },
  destination: { type: 'Point', coordinates: [-2.4, 36.83] },
  originName: 'Roquetas de Mar',
  destinationName: 'Campus UAL · Parking P1 (Sur)',
  vehicle: { brand: 'Seat', model: 'Ibiza', color: 'blue' },
  driver: { id: 'd1', name: 'Lucía Cortés', avatarKey: null, tripCount: 3, rating: null },
} as unknown as Trip;

const request = (changes: Partial<SeatRequest> = {}): SeatRequest =>
  ({
    id: 'r1',
    trip: { id: 't1' },
    status: 'accepted',
    direction: 'to-campus',
    seats: 1,
    pickupName: 'Calle Profesor Mulian, 29',
    pickupLocation: { type: 'Point', coordinates: [-2.46, 36.84] },
    boardCode: '7192',
    boardedAt: null,
    vehiclePlate: '1269GFD',
    ...changes,
  }) as SeatRequest;

const RENDERER = {
  initialize: vi.fn(),
  render: vi.fn(),
  center: vi.fn(),
  setBottomInset: vi.fn(),
  setCarTitle: vi.fn(),
  setRoute: vi.fn(),
  destroy: vi.fn(),
};

describe('PassengerLiveTripPage', () => {
  let page: PassengerLiveTripPage;
  let root: HTMLElement;
  let showSuccess: ReturnType<typeof vi.fn>;
  // La ventana del formulario de la incidencia (escritorio): se envía
  const createModal = vi.fn().mockResolvedValue({
    present: () => Promise.resolve(),
    onWillDismiss: () => Promise.resolve({ data: { reported: true } }),
  });
  let showError: ReturnType<typeof vi.fn>;
  let arrive: ReturnType<typeof vi.fn>;
  let getTrip: ReturnType<typeof vi.fn>;

  async function render(
    req: SeatRequest = request(),
    trip: Trip = TRIP,
    mine: SeatRequest[] = [],
  ): Promise<void> {
    showSuccess = vi.fn();
    showError = vi.fn();
    arrive = vi.fn();
    getTrip = vi.fn().mockResolvedValue(trip);
    TestBed.configureTestingModule({
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        provideCatalogsForTests(),
        {
          provide: SeatRequestsService,
          useValue: {
            getMine: vi.fn().mockResolvedValue(req),
            listMine: vi.fn().mockResolvedValue(mine),
            arrive,
          },
        },
        {
          provide: TripsService,
          useValue: { getTrip, getRoute: vi.fn().mockResolvedValue({ geometry: null }) },
        },
        {
          provide: ChatService,
          useValue: {
            listContacts: vi
              .fn()
              .mockResolvedValue([
                { id: 'd1', name: 'Lucía Cortés', phone: '+34600111222', role: 'driver' },
              ]),
          },
        },
        {
          provide: ToastService,
          useValue: { showSuccess, showError, showInfo: vi.fn() },
        },
        {
          provide: TrackingService,
          useValue: { getLatest: vi.fn().mockRejectedValue(new Error()) },
        },
        { provide: LocationService, useValue: { checkPermission: vi.fn() } },
        { provide: LOAD_LEAFLET, useValue: vi.fn().mockResolvedValue({}) },
        { provide: LIVE_TRIP_MAP_RENDERER_FACTORY, useValue: () => RENDERER },
        {
          provide: TripReviewsService,
          useValue: { create: vi.fn().mockResolvedValue({ id: 'rev1' }) },
        },
        { provide: ModalController, useValue: { create: createModal } },
        {
          provide: TripLiveShareService,
          useValue: { shareTrip: vi.fn().mockResolvedValue(undefined) },
        },
      ],
    });
    const fixture = TestBed.createComponent(PassengerLiveTripPage);
    fixture.componentRef.setInput('id', 'r1');
    await fixture.whenStable();
    fixture.detectChanges();
    page = fixture.componentInstance;
    root = fixture.nativeElement as HTMLElement;
  }

  it('takes the passenger to the new seat once it replaced this one, without rating', async () => {
    const navigate = vi.spyOn(Router.prototype, 'navigateByUrl').mockResolvedValue(true);
    const replacement = {
      id: 'r2',
      status: 'accepted',
      replacesRequestId: 'r1',
      trip: { id: 't2' },
    } as SeatRequest;

    // Se la soltamos al aceptarle la otra, y el viaje terminó sin pasajeros
    await render(request({ status: 'cancelled' }), { ...TRIP, status: 'finished' }, [replacement]);

    expect(page.phase()).not.toBe('finished');
    expect(showSuccess).toHaveBeenCalledWith(
      'Te han aceptado en el otro viaje. Hemos liberado tu plaza en este, sin penalización.',
    );
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/tabs/trips/requests/r2');
    navigate.mockRestore();
  });

  it('waits for the driver: the code, the car to look for and the minutes in live', async () => {
    await render();

    expect(page.phase()).toBe('waiting');
    expect(page.heroTitle()).toBe('Esperando a Lucía');
    expect(root.querySelectorAll('.ride__code-digits span[aria-hidden="true"]')).toHaveLength(4);
    // El lector, los dígitos uno a uno (texto oculto: un div no admite aria-label)
    expect(root.querySelector('.ride__code-digits .visually-hidden')?.textContent).toMatch(
      /^\d( \d){3}$/,
    );
    expect(root.querySelector('.ride__code-digits')?.hasAttribute('aria-label')).toBe(false);
    expect(root.textContent).toContain('Conduce');
    expect(root.textContent).toContain('Seat Ibiza');
    // En curso, el nombre sin abrir el perfil (sería una ventana sobre la hoja)
    // y, debajo, su correo
    expect(root.querySelector('.ride__driver-name app-participant-link')).toBeNull();
    expect(root.querySelector('app-participant-email')).not.toBeNull();
    expect(page.stages()[0].state).toBe('current');

    page.liveStatus.set({
      pickupMinutes: 3,
      destinationMinutes: 12,
      destinationMeters: 4000,
      isTogether: false,
      isStale: false,
    });
    expect(page.etaText()).toBe('Llega en 3 min');
    page.liveStatus.update((status) => (status ? { ...status, isStale: true } : status));
    expect(page.etaText()).toBe('Sin posición');
  });

  it('heads to the campus once on board, and is arriving within 300 m', async () => {
    await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }));

    expect(page.heroTitle()).toBe('Rumbo al campus');
    page.liveStatus.set({
      pickupMinutes: null,
      destinationMinutes: 1,
      destinationMeters: 200,
      isTogether: true,
      isStale: false,
    });
    expect(page.heroTitle()).toBe('Llegando al campus');
    expect(page.stages()[2].state).toBe('current');
    expect(page.etaText()).toBe('Llegando');
  });

  it('heads home on the way back, without the arriving stage', async () => {
    await render(
      request({
        boardedAt: '2099-01-15T06:45:00.000Z',
        direction: 'from-campus',
        pickupLocation: null,
      }),
    );

    expect(page.heroTitle()).toBe('Rumbo a casa');
    expect(page.pickupLocation()).toEqual(TRIP.origin);
  });

  it('says it has arrived and lets the passenger review the driver', async () => {
    await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }), {
      ...TRIP,
      status: 'finished',
    });

    expect(page.phase()).toBe('finished');
    expect(root.textContent).toContain('Tu viaje ha terminado');
    expect(root.querySelector('app-trip-review-form')).not.toBeNull();
  });

  it('cannot be followed before the trip starts', async () => {
    await render(request(), { ...TRIP, status: 'confirmed' });

    expect(page.isLive()).toBe(false);
    expect(root.textContent).toContain('Este viaje no está en curso');
  });

  it('on desktop reports an incident in a dialog and goes back to Tus viajes', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    await page.handleReport();
    expect(createModal).toHaveBeenCalledWith(
      expect.objectContaining({ componentProps: { tripId: TRIP.id, isDriver: false } }),
    );
    expect(page.isReportingIncident()).toBe(false);
    expect(showSuccess).toHaveBeenCalledWith('Incidencia registrada. Tu plaza ha sido cancelada.');
    expect(navigate).toHaveBeenCalledWith('/tabs/trips');
  });

  it('stays in the trip if the incident dialog is dismissed without reporting', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    createModal.mockResolvedValueOnce({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data: undefined }),
    });

    await page.handleReport();
    expect(showSuccess).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the inline incident form on mobile and ignores reporting without a trip', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );
    try {
      await render(request(), null as unknown as Trip);
      createModal.mockClear();
      await page.handleReport();
      expect(page.isReportingIncident()).toBe(false);
      expect(createModal).not.toHaveBeenCalled();

      TestBed.resetTestingModule();
      await render();
      await page.handleReport();
      expect(page.isReportingIncident()).toBe(true);
      expect(createModal).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows the delay options in the sheet on mobile, and leaves from them', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );
    const navigate = vi.spyOn(Router.prototype, 'navigateByUrl').mockResolvedValue(true);
    try {
      await render();
      const expand = vi.spyOn(page.sheet, 'expand').mockImplementation(() => undefined);

      page.handleDelayOptions();
      expect(page.isDelayOptionsOpen()).toBe(true);
      expect(expand).toHaveBeenCalled();

      page.handleDelayOptionsClosed();
      expect(page.isDelayOptionsOpen()).toBe(false);
      // Ya cerradas, no hace nada
      page.handleDelayOptionsClosed();
      expect(page.isDelayOptionsOpen()).toBe(false);

      page.handleDelayOptions();
      page.handleLeftFromOptions(request({ status: 'cancelled' }));
      expect(page.isDelayOptionsOpen()).toBe(false);
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/tabs/trips/requests/r1'));
    } finally {
      navigate.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('calls the driver', async () => {
    await render();
    await TestBed.inject(TripCallService).loadContacts('t1');
    const openPhone = vi
      .spyOn(TestBed.inject(TripCallService), 'openPhone')
      .mockImplementation(() => undefined);

    page.handleCallDriver();

    expect(page.callDriverLabel()).toContain('Lucía');
    expect(openPhone).toHaveBeenCalledWith('+34600111222');
  });

  it('asks before «He llegado» and then closes the seat', async () => {
    const onBoard = request({ boardedAt: '2099-01-15T06:45:00.000Z' });
    await render(onBoard);
    const event = new Event('click');
    const preventDefault = vi.spyOn(event, 'preventDefault');
    arrive.mockResolvedValue({ ...onBoard, status: 'completed' });

    page.handleArrive(event);
    expect(preventDefault).toHaveBeenCalled();
    expect(page.pendingConfirm()).toEqual({ kind: 'arrive' });

    await page.handleConfirmPending();
    expect(arrive).toHaveBeenCalledWith('r1');
    expect(page.request()?.status).toBe('completed');
    // Vuelve a cargar el viaje (por si ya se ha cerrado)
    await vi.waitFor(() => expect(getTrip).toHaveBeenCalledTimes(2));
    expect(page.pendingConfirm()).toBeNull();
    expect(page.isArriving()).toBe(false);
    expect(page.isConfirming()).toBe(false);
  });

  // «Reintentar» del aviso de «sin conexión»: vuelve a pedir la plaza y el viaje
  it('loads the request and the trip again on retry', async () => {
    await render();
    expect(getTrip).toHaveBeenCalledTimes(1);

    page.handleRetryLoad();

    await vi.waitFor(() => expect(getTrip).toHaveBeenCalledTimes(2));
  });

  it('does nothing on «He llegado» while it is already saving', async () => {
    await render();

    page.isArriving.set(true);
    page.handleArrive();
    expect(page.pendingConfirm()).toBeNull();

    await page.handleConfirmPending();
    expect(arrive).not.toHaveBeenCalled();
  });

  it.each([
    ['PASSENGER_NOT_BOARDED', 'Aún no consta que hayas subido'],
    ['TRIP_NOT_IN_PROGRESS', 'El viaje ya no está en curso.'],
    ['INTERNAL_ERROR', 'No hemos podido marcar tu llegada'],
  ])('explains why «He llegado» failed (%s)', async (code, message) => {
    await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }));
    arrive.mockRejectedValue(new ApiError(code, 409));

    page.handleArrive();
    await page.handleConfirmPending();

    expect(showError).toHaveBeenCalledWith(expect.stringContaining(message));
    expect(page.isArriving()).toBe(false);
    expect(page.pendingConfirm()).toBeNull();
  });

  it('lets an unexpected error of «He llegado» through', async () => {
    await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }));
    arrive.mockRejectedValue(new TypeError('boom'));

    page.handleArrive();
    await expect(page.handleConfirmPending()).rejects.toThrow('boom');
    expect(showError).not.toHaveBeenCalled();
    expect(page.isArriving()).toBe(false);
  });

  it('shares the trip with someone they trust', async () => {
    await render();
    const shareTrip = TestBed.inject(TripLiveShareService).shareTrip;

    await page.handleShareTrip();

    expect(shareTrip).toHaveBeenCalledWith({
      tripId: TRIP.id,
      title: 'Mi viaje en Carpooling UAL',
      text: page.safetyShareText(),
    });
    expect(page.safetyShareText()).toContain('Roquetas de Mar');
  });

  it('keeps the review it sent and stays on the summary', async () => {
    await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }), {
      ...TRIP,
      status: 'finished',
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const review = { id: 'rev1', rating: 5 } as unknown as GivenReview;

    await page.handleReviewDone('sent', review);

    expect(page.reviewState()).toBe('sent');
    expect(page.givenReview()).toBe(review);
    expect(navigate).not.toHaveBeenCalled();
  });

  // Con «Ahora no» no queda nada que enseñar: a Tus viajes
  it('leaves to Tus viajes when the review is skipped', async () => {
    await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }), {
      ...TRIP,
      status: 'finished',
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const close = vi.spyOn(page.sheet, 'close');

    await page.handleReviewDone('skipped');

    expect(page.reviewState()).toBe('skipped');
    expect(page.givenReview()).toBeNull();
    expect(close).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/tabs/trips');
  });

  it('uses the row of short buttons on a tablet, with the SOS in the corner', async () => {
    // Escritorio, pero sin el ancho de WIDE_ASIDE_MEDIA_QUERY
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === DESKTOP_MEDIA_QUERY,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }));

      expect(page.hasActionRows()).toBe(false);
      expect(root.querySelector('.live-actions--compact')).not.toBeNull();
      expect(root.querySelector('.icon-btns-open')).toBeNull();
      expect(root.querySelectorAll('.ride__side .section-item')).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the action rows on a wide screen', async () => {
    await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }));

    expect(page.hasActionRows()).toBe(true);
    expect(root.querySelector('.live-actions')).toBeNull();
    expect(root.querySelector('.live-group--actions .section-item')).not.toBeNull();
  });

  it('puts the notice of a finished trip above the map on a wide screen', async () => {
    await render(request({ status: 'completed', boardedAt: '2099-01-15T06:45:00.000Z' }), {
      ...TRIP,
      status: 'finished',
    });

    const notice = root.querySelector('.ride__main > .notice');
    expect(notice?.textContent).toContain('Este viaje ya terminó.');
    expect(notice?.nextElementSibling?.classList).toContain('ride__map-card');
    // En «Otras acciones» ya no se repite dentro de la columna de reportar
    expect(root.querySelector('.live-group--actions .notice')).toBeNull();
  });

  it('shows no notice above the map while the trip is on', async () => {
    await render(request({ boardedAt: '2099-01-15T06:45:00.000Z' }));

    expect(page.closedNotice()).toBeNull();
    expect(root.querySelector('.ride__main > .notice')).toBeNull();
  });

  it('knows the phase of the passenger in the trip', () => {
    expect(ridePhase(request(), { ...TRIP, status: 'finished' })).toBe('finished');
    expect(ridePhase(request({ boardedAt: 'x' }), TRIP)).toBe('on_board');
    expect(ridePhase(request(), TRIP)).toBe('waiting');
    // Se la soltamos al aceptarle otra y el viaje terminó sin pasajeros
    expect(ridePhase(request({ status: 'cancelled' }), { ...TRIP, status: 'finished' })).toBe(
      'waiting',
    );
  });

  it('covers fallback names, null trip guards, lifecycle hooks, and liveShare failure', async () => {
    await render(
      request({
        pickupName: null,
        pickupLocation: null,
        direction: 'to-campus',
        boardedAt: '2099-01-15T06:45:00.000Z',
      }),
      {
        ...TRIP,
        vehicle: null,
        driver: { ...TRIP.driver, name: '' },
      } as unknown as Trip,
    );

    expect(page.driverName()).toBeTruthy();
    expect(page.pickupName()).toBeTruthy();
    expect(page.pickupLocation()).toBeNull();
    expect(page.safetyShareText()).toBeTruthy();
    expect(page.arriveCard()).toBe('early');

    page.ionViewWillLeave();
    expect(page.isPageVisible()).toBe(false);
    page.ionViewWillEnter();
    expect(page.isPageVisible()).toBe(true);

    // When trip and request are cleared
    page.tripResource.set(undefined as never);
    expect(page.safetyShareText()).toBe('');
    expect(page.canCallDriver()).toBe(false);
    page.handleCallDriver();
    await page.handleShareTrip();
    expect(TestBed.inject(TripLiveShareService).shareTrip).toHaveBeenLastCalledWith(
      expect.objectContaining({ tripId: null }),
    );

    page.requestResource.set(undefined as never);
    await (page as unknown as { arrive: () => Promise<void> }).arrive();
  });
});
