import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { PermissionPromptsService } from '../../../core/services/push/permission-prompts.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { SeatRequest } from '../../../core/models/seat-request.model';
import { TripResult } from '../../../core/models/trip-result.model';
import { TripSearch } from '../../../core/models/trip-search.model';
import { SeatRequestsService } from '../../../core/services/requests/seat-requests.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { PARKING_P1, ROQUETAS } from '../trip-search.testing';
import { TripSearchStateService } from '../trip-search-state.service';
import { TripDetailPage } from './trip-detail.page';
import { ConfirmService } from '../../../core/services/ui/confirm.service';
import { AvatarsService } from '../../../core/services/users/avatars.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { provideCatalogsForTests } from '../../../core/services/catalogs/catalogs.testing';
import { HeadingContentService } from '../../../core/services/ui/heading-content.service';

const SEARCH: TripSearch = {
  place: ROQUETAS,
  parking: PARKING_P1,
  direction: 'to-campus',
  date: '2026-10-27',
  time: '08:20',
  margin: 20,
  seats: 2,
};

// Un viaje de los resultados de esa búsqueda
const RESULT: TripResult = {
  id: 't1',
  direction: 'to-campus',
  arrivalAt: '2026-10-27T08:12:00.000Z',
  departureTime: '07:40',
  arrivalTime: '08:12',
  origin: 'Roquetas de Mar',
  destination: 'Campus UAL · Parking P1',
  driver: { name: 'Lucía Cortés', avatarKey: null, isEmailVerified: true },
  freeSeats: 2,
  pickupDetourMinutes: 3,
  passengerStop: ROQUETAS.name,
  vehicle: { brand: 'Seat', model: 'Ibiza', color: 'white' },
};

function seatRequest(status: SeatRequest['status'], plate: string | null = null): SeatRequest {
  return {
    id: 'r1',
    trip: { id: 't1' },
    passenger: { id: 'p1', name: 'Mario Pérez' },
    isPriority: false,
    status,
    seats: 2,
    requestedAt: '2026-10-27T06:00:00.000Z',
    answeredAt: null,
    cancelledAt: null,
    vehiclePlate: plate,
  };
}

describe('TripDetailPage', () => {
  const offerPush = vi.fn().mockResolvedValue(undefined);
  let fixture: ComponentFixture<TripDetailPage>;
  let requests: Record<string, ReturnType<typeof vi.fn>>;
  let trips: Record<string, ReturnType<typeof vi.fn>>;
  let showError: ReturnType<typeof vi.fn>;

  async function render(
    id: string,
    search: TripSearch | null,
    mine: SeatRequest[] = [],
    routeError = false,
  ): Promise<HTMLElement> {
    requests = {
      listMine: vi.fn().mockResolvedValue(mine),
      request: vi.fn().mockResolvedValue(seatRequest('pending')),
      cancel: vi.fn().mockResolvedValue(seatRequest('cancelled')),
    };
    trips = {
      getTrip: vi.fn().mockResolvedValue({
        id: 't1',
        '@type': 'Trip',
        departureAt: '2026-10-27T07:40:00.000Z',
        offeredSeats: 3,
        availableSeats: 2,
        maxDetourMin: 10,
        status: 'published',
        startedAt: null,
        origin: { type: 'Point', coordinates: [-2.5, 36.8] },
        destination: { type: 'Point', coordinates: [-2.4, 36.83] },
        originName: 'Roquetas de Mar',
        destinationName: 'Campus UAL · Parking P1',
        isLocationApproximate: true,
        vehicleId: 'v1',
        vehicle: { brand: 'Seat', model: 'Ibiza', color: 'white' },
        driver: {
          id: 'd1',
          name: 'Lucía Cortés',
          avatarKey: null,
          preferences: { conversation: null, music: null, smoking: null, pets: null },
          tripCount: 0,
          rating: null,
        },
      }),
      getRoute: routeError
        ? vi.fn().mockRejectedValue(new Error('offline'))
        : vi.fn().mockResolvedValue({
            tripId: 't1',
            distanceKm: 12,
            durationMin: 32,
            geometry: {
              type: 'LineString',
              coordinates: [
                [-2.5, 36.8],
                [-2.4, 36.83],
              ],
            },
            source: 'osrm',
            tripStatus: 'published',
            startedAt: null,
            estimatedArrivalAt: '2026-10-27T08:12:00.000Z',
          }),
    };
    showError = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [TripDetailPage],
      providers: [
        provideAppTransloco(),
        provideCatalogsForTests(),
        provideIonicAngular(),
        { provide: PermissionPromptsService, useValue: { offerPush } },
        provideRouter([]),
        { provide: AvatarsService, useValue: { getGraphic: () => Promise.resolve(null) } },
        { provide: SeatRequestsService, useValue: requests },
        { provide: TripsService, useValue: trips },
        { provide: ToastService, useValue: { showError } },
      ],
    });
    const state = TestBed.inject(TripSearchStateService);
    if (search) {
      state.set(search);
      state.setResults([RESULT]);
    } else {
      state.clear();
    }
    fixture = TestBed.createComponent(TripDetailPage);
    fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const texts = (root: HTMLElement, selector: string): string[] =>
    Array.from(root.querySelectorAll(selector), (element) => element.textContent?.trim() ?? '');

  it('shows the trip of the results with its times, its stops and its seats', async () => {
    const root = await render('t1', SEARCH);

    expect(fixture.componentInstance.headingTitle()).toContain('Ida al campus');
    const stops = texts(root, '.route-timeline__stop');
    // Quien busca ve su trayecto: su recogida y la llegada, sin la salida del
    // conductor (ni en la lista ni en el mapa)
    expect(stops).toHaveLength(2);
    expect(stops[0]).toContain('Tu punto de recogida');
    expect(stops[1]).toContain('Campus UAL · Parking P1');
    expect(root.textContent).not.toContain('Salida del conductor');
    expect(root.querySelector('app-trip-route-map')).not.toBeNull();
    expect(trips['getRoute']).toHaveBeenCalledWith('t1');
    expect(root.querySelector('.trip-detail__facts')?.textContent).toContain('Plazas libres');

    const page = fixture.componentInstance;
    expect(page.mapEnds()?.origin).toEqual({
      coordinates: ROQUETAS.coordinates,
      label: ROQUETAS.name,
    });

    // La hora de recogida, junto a su punto
    TestBed.inject(TripSearchStateService).setResults([{ ...RESULT, pickupTime: '07:52' }]);
    expect(page.stops()[0].time).toBe('07:52');
  });

  it('shows who drives, who decides, and the vehicle for recognition', async () => {
    const root = await render('t1', SEARCH);

    expect(root.querySelector('app-trip-driver')?.textContent).toContain('Lucía Cortés');
    expect(root.querySelector('.trip-detail__vehicle')?.textContent).toContain('Seat Ibiza');
    // La matrícula, solo con la plaza aceptada
    expect(root.querySelector('.trip-detail__vehicle')?.textContent).not.toContain('1234BCD');
  });

  it('shows the map error when the route cannot be loaded', async () => {
    const root = await render('t1', SEARCH, [], true);

    expect(root.textContent).toContain('No pudimos cargar el mapa de la ruta.');
    expect(root.querySelector('app-trip-route-map')).toBeNull();
  });

  it('goes back to the delayed trip after requesting a seat that replaces it', async () => {
    await render('t1', { ...SEARCH, relocationRequestId: 'old', replacesRequestId: 'old' });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    requests['request'].mockResolvedValue({ ...seatRequest('pending'), replacesRequestId: 'old' });

    await fixture.componentInstance.handleRequest();

    expect(requests['request']).toHaveBeenCalledWith(
      't1',
      2,
      expect.objectContaining({ replacesRequestId: 'old' }),
    );
    expect(navigate).toHaveBeenCalledWith('/tabs/trips/ride/old');
  });

  it('requests the seats of the search and shows it pending', async () => {
    const root = await render('t1', SEARCH);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const button = root.querySelector<HTMLIonButtonElement>('.trip-detail__actions ion-button');
    expect(button?.textContent?.trim()).toBe('Solicitar 2 plazas');

    await fixture.componentInstance.handleRequest();
    await fixture.whenStable();

    expect(requests['request']).toHaveBeenCalledWith('t1', 2, {
      pickup: {
        direction: 'to-campus',
        location: { type: 'Point', coordinates: ROQUETAS.coordinates },
        name: ROQUETAS.name,
      },
      replacesRequestId: undefined,
    });
    expect(navigate).toHaveBeenCalledWith('/tabs/trips/requests/r1');
    expect(offerPush).toHaveBeenCalledWith('request');
    expect(root.textContent).toContain('Solicitud enviada. Falta la respuesta de Lucía.');
    expect(root.textContent).toContain('Cancelar solicitud');
  });

  // Sin desactivar el botón (se perdía el foco y el lector decía «no
  // disponible»): ocupado, con su spinner, y el segundo clic no hace nada
  it('shows a spinner and ignores a second click while requesting seats', async () => {
    const root = await render('t1', SEARCH);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    let resolveRequest: ((request: SeatRequest) => void) | undefined;
    requests['request'].mockImplementation(
      () => new Promise<SeatRequest>((resolve) => (resolveRequest = resolve)),
    );

    const submission = fixture.componentInstance.handleRequest();
    fixture.detectChanges();
    expect(root.querySelector('ion-spinner')).not.toBeNull();
    const button = root.querySelector<HTMLIonButtonElement>('ion-button[type="submit"]');
    expect(button?.disabled).toBeFalsy();
    expect(button?.getAttribute('aria-busy')).toBe('true');
    await fixture.componentInstance.handleRequest();
    expect(requests['request']).toHaveBeenCalledTimes(1);

    if (!resolveRequest) {
      throw new Error('The request promise did not expose its resolver');
    }
    resolveRequest(seatRequest('pending'));
    await submission;
    fixture.detectChanges();
    expect(root.querySelector('ion-spinner')).toBeNull();
  });

  it('shows the accepted request with the plate', async () => {
    const root = await render('t1', SEARCH, [seatRequest('accepted', '1234BCD')]);

    expect(root.textContent).toContain('Lucía ha aceptado tu solicitud.');
    expect(root.textContent).toContain('1234BCD');
    expect(root.textContent).not.toContain('Solicitar 2 plazas');
  });

  it('shows the driver preferences from the trip details', async () => {
    const root = await render('t1', SEARCH);
    const page = fixture.componentInstance;
    const data = page.tripData.value()!;
    page.tripData.set({
      ...data,
      trip: {
        ...data.trip,
        driver: {
          ...data.trip.driver,
          preferences: { conversation: 'quiet', music: null, smoking: null, pets: null },
        },
      },
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.querySelector('.trip-detail__preferences')?.textContent).toContain('Ir tranquilo');
  });

  it('omits the vehicle section when the trip has no vehicle', async () => {
    const root = await render('t1', SEARCH);
    const tripWithoutVehicle = { ...RESULT };
    delete tripWithoutVehicle.vehicle;
    TestBed.inject(TripSearchStateService).setResults([tripWithoutVehicle]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(root.querySelector('.trip-detail__vehicle')).toBeNull();
  });

  it('lets the passenger request again after cancelling their previous request', async () => {
    const root = await render('t1', SEARCH, [seatRequest('cancelled')]);

    expect(root.textContent).toContain('Cancelaste tu solicitud.');
    expect(root.querySelector('.trip-detail__action-block ion-button')?.textContent).toContain(
      'Solicitar 2 plazas',
    );
    expect(root.textContent).not.toContain('Primero solicitas');
  });

  it('shows the closed-trip state when the request has expired', async () => {
    const root = await render('t1', SEARCH, [seatRequest('expired')]);

    expect(root.textContent).toContain('Tu solicitud caducó.');
    expect(root.textContent).toContain('las solicitudes se cierran 10 minutos antes de la salida');
    expect(root.querySelector('ion-button[disabled]')?.textContent).toContain('Solicitar 2 plazas');
    expect(root.textContent).toContain(
      'Las solicitudes se cerraron 10 minutos antes de la salida.',
    );
  });

  it('lets request again after a rejection', async () => {
    const root = await render('t1', SEARCH, [seatRequest('rejected')]);

    expect(root.textContent).toContain('Tu solicitud no se aceptó.');
    expect(fixture.componentInstance.canRequest()).toBe(true);
    // Solo el aviso de la solicitud anterior, sin el de cómo funciona
    expect(root.textContent).not.toContain('Primero solicitas');
  });

  it('explains how requesting works when there was no request before', async () => {
    const root = await render('t1', SEARCH);

    expect(fixture.componentInstance.hasClosedRequest()).toBe(false);
    expect(root.textContent).toContain('Primero solicitas y Lucía decide');
  });

  it('puts the seat request first in the side column', async () => {
    const root = await render('t1', SEARCH);

    expect(root.querySelector('.trip-detail__aside .trip-detail__actions')).not.toBeNull();
    expect(
      root.querySelector('.trip-detail__aside .trip-detail__actions')?.nextElementSibling,
    ).toBe(root.querySelector('.trip-detail__aside ion-card:not(.trip-detail__actions)'));
  });

  it('warns before requesting when the trip goes to another parking', async () => {
    const root = await render('t1', SEARCH);
    expect(fixture.componentInstance.otherParkingNotice()).toBeNull();

    TestBed.inject(TripSearchStateService).setResults([
      { ...RESULT, otherParking: 'Parking P3 (Este)' },
    ]);
    await fixture.whenStable();

    const notice = root.querySelector('.trip-detail__action-block .notice');
    expect(notice?.textContent).toContain('Este viaje llega al Parking P3 (Este)');
    expect(notice?.textContent).toContain(`No es el ${PARKING_P1.name} que buscabas`);
  });

  it('cancels only after confirming it', async () => {
    await render('t1', SEARCH, [seatRequest('pending')]);
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValueOnce(false);

    await fixture.componentInstance.handleCancel();
    expect(requests['cancel']).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(true);
    await fixture.componentInstance.handleCancel();
    expect(requests['cancel']).toHaveBeenCalledWith('r1');
    expect(fixture.componentInstance.request()?.status).toBe('cancelled');
  });

  it('shows the API error when the request fails', async () => {
    await render('t1', SEARCH);
    requests['request'].mockRejectedValue(new Error('down'));

    await fixture.componentInstance.handleRequest();

    expect(showError).toHaveBeenCalled();
    expect(fixture.componentInstance.isSending()).toBe(false);
  });

  it('speaks of coming back from the campus', async () => {
    await render('t1', { ...SEARCH, direction: 'from-campus', time: '14:00' });

    expect(fixture.componentInstance.headingTitle()).toContain('Vuelta del campus');
  });

  it('puts its heading back once the page has entered (after the navigation clears it)', async () => {
    await render('t1', SEARCH);
    const show = vi.spyOn(TestBed.inject(HeadingContentService), 'show');

    fixture.componentInstance.ionViewDidEnter();

    expect(show).toHaveBeenCalled();
  });

  it('does not find the trip without a search or when it is not in the results', async () => {
    expect((await render('t1', null)).textContent).toContain('No encontramos este viaje');
    const pageNoTrip = fixture.componentInstance;
    expect(pageNoTrip.headingTitle()).toBe('');
    expect(pageNoTrip.stops()).toEqual([]);
    expect(pageNoTrip.mapEnds()).toBeNull();
    expect(pageNoTrip.seatSummary()).toBe('');
    expect(pageNoTrip.facts()).toEqual([]);
    expect(pageNoTrip.driverFirstName()).toBe('');
    expect(pageNoTrip.seats()).toBe(1);
    expect(pageNoTrip.headerBadge().kind).toBe('accepted');
    pageNoTrip.ionViewDidEnter();
    pageNoTrip.ionViewWillLeave();
    await pageNoTrip.handleRequest();
    await pageNoTrip.handleCancel();

    TestBed.resetTestingModule();
    expect((await render('t2', SEARCH)).textContent).toContain('No encontramos este viaje');
  });

  it('covers approximate locations, missing origin/destination names, single free seat, and autoAccept', async () => {
    const root = await render('t1', {
      ...SEARCH,
      direction: 'to-campus',
      place: { ...ROQUETAS, locality: '' },
    });
    const page = fixture.componentInstance;

    // Update tripData with null originName/destinationName, approximate location, and autoAccept
    page.tripData.set({
      trip: {
        id: 't1',
        '@type': 'Trip',
        departureAt: '2026-10-27T07:40:00.000Z',
        offeredSeats: 3,
        availableSeats: 1,
        maxDetourMin: 10,
        status: 'published',
        startedAt: null,
        origin: { type: 'Point', coordinates: [-2.5, 36.8] },
        destination: { type: 'Point', coordinates: [-2.4, 36.83] },
        originName: null,
        destinationName: 'Otro destino distinto',
        isLocationApproximate: true,
        autoAccept: true,
        vehicleId: 'v1',
        vehicle: { brand: 'Seat', model: 'Ibiza', color: 'white' },
        driver: {
          id: 'd1',
          name: 'Lucía Cortés',
          avatarKey: null,
          preferences: undefined,
          tripCount: 0,
          rating: null,
        },
      } as never,
      route: null as never,
    });

    fixture.detectChanges();
    expect(page.isAutoAccept()).toBe(true);
    expect(root.textContent).toContain('Reserva directa (aceptación automática)');
    expect(root.textContent).toContain('Reservar 2 plazas');
    expect(page.stops()).toHaveLength(2);
    expect(page.stops()[1].detail).toContain(PARKING_P1.name);
    expect(page.mapEnds()?.origin.isApproximate).toBeUndefined();

    // Also cover null destinationName fallback in stops() and mapEnds()
    page.tripData.set({
      ...page.tripData.value()!,
      trip: {
        ...page.tripData.value()!.trip,
        originName: PARKING_P1.name,
        destinationName: null,
      },
    });
    expect(page.stops()[1].name).toBe('Campus UAL');
    expect(page.mapEnds()?.destination.label).toBeTruthy();

    // Switch search to from-campus where originName matches searchedParking and locality is empty
    const state = TestBed.inject(TripSearchStateService);
    state.set({
      ...SEARCH,
      direction: 'from-campus',
      place: { ...ROQUETAS, locality: '' },
    });
    state.setResults([{ ...RESULT, freeSeats: 1 }]);
    // Al volver: el campus y su bajada, sin el destino del conductor
    expect(page.stops()).toHaveLength(2);
    expect(page.stops()[1]).toEqual({ name: ROQUETAS.name, detail: 'Donde te bajas' });
    expect(page.mapEnds()?.destination).toEqual({
      coordinates: ROQUETAS.coordinates,
      label: ROQUETAS.name,
    });
    expect(page.headerBadge().kind).toBe('pending');

    // Also cover from-campus with null originName
    page.tripData.set({
      ...page.tripData.value()!,
      trip: {
        ...page.tripData.value()!.trip,
        originName: null,
      },
    });
    expect(page.mapEnds()?.origin.label).toBe(PARKING_P1.name);

    // Cover headerBadge for pending and accepted requests
    page.myRequest.set(seatRequest('pending'));
    expect(page.headerBadge().kind).toBe('pending');
    page.myRequest.set(seatRequest('accepted'));
    expect(page.headerBadge().kind).toBe('accepted');

    // Seat summary fallback when tripData value is cleared
    page.tripData.set(undefined);
    expect(page.seatSummary()).toBeTruthy();
  });
});
