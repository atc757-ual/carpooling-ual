import { ApiError } from '../../../core/models/api-error.model';
import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { Trip } from '../../../core/models/driver.model';
import { SeatRequest } from '../../../core/models/seat-request.model';
import { ChatService } from '../../../core/services/chat/chat.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { SeatRequestsService } from '../../../core/services/requests/seat-requests.service';
import { ConfirmService } from '../../../core/services/ui/confirm.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { TripCallService } from '../../../core/services/trips/trip-call.service';
import { TripLiveShareService } from '../../../core/services/trips/trip-live-share.service';
import { TripShareService } from '../../../core/services/trips/trip-share.service';
import { AvatarsService } from '../../../core/services/users/avatars.service';
import { TripReviewsService } from '../../../core/services/users/trip-reviews.service';
import { TripSearchStateService } from '../../matching/trip-search-state.service';
import { provideCatalogsForTests } from '../../../core/services/catalogs/catalogs.testing';
import { PassengerRequestActions } from './passenger-request-actions/passenger-request-actions';
import { PassengerRequestDetailPage } from './passenger-request-detail.page';
import { PassengerRequestRoute } from './passenger-request-route/passenger-request-route';

const TRIP: Trip = {
  id: 't1',
  code: 'VJ-0001',
  departureAt: '2099-01-15T06:40:00.000Z',
  offeredSeats: 3,
  availableSeats: 2,
  maxDetourMin: 10,
  pickupMode: 'on_route',
  maxDetourM: 500,
  stops: [],
  vehicleId: 'v1',
  status: 'published',
  origin: { type: 'Point', coordinates: [-2.6146, 36.7642] },
  destination: { type: 'Point', coordinates: [-2.4, 36.83] },
  originName: 'Roquetas de Mar',
  destinationName: 'Campus UAL · Parking P1 (Sur)',
  isLocationApproximate: false,
  vehicle: { brand: 'Seat', model: 'Ibiza', color: 'blue' },
  driver: {
    id: 'd1',
    name: 'Lucía Cortés',
    avatarKey: 'sun',
    preferences: { conversation: 'quiet', music: 'soft', smoking: 'no', pets: null },
    tripCount: 12,
    rating: 4.8,
  },
};

function seatRequest(
  status: SeatRequest['status'],
  changes: Partial<SeatRequest> = {},
): SeatRequest {
  return {
    id: 'r1',
    trip: { id: 't1' },
    passenger: { id: 'p1', name: 'Mario Pérez' },
    status,
    isPriority: false,
    seats: 1,
    direction: 'to-campus',
    pickupLocation: { type: 'Point', coordinates: [-2.46, 36.84] },
    pickupName: 'Calle Profesor Mulián, 29',
    pickupAt: '2099-01-15T06:52:00.000Z',
    requestedAt: '2099-01-14T21:04:00.000Z',
    answeredAt: null,
    cancelledAt: null,
    vehiclePlate: status === 'accepted' ? '1234BCD' : null,
    ...changes,
  };
}

describe('PassengerRequestDetailPage', () => {
  let fixture: ComponentFixture<PassengerRequestDetailPage>;
  let requests: Record<string, ReturnType<typeof vi.fn>>;
  let showError: ReturnType<typeof vi.fn>;
  let showSuccess: ReturnType<typeof vi.fn>;
  let showInfo: ReturnType<typeof vi.fn>;

  async function render(
    request: SeatRequest | null = seatRequest('pending'),
    trip: Trip | Error = TRIP,
  ): Promise<HTMLElement> {
    requests = {
      getMine: vi
        .fn()
        .mockImplementation(() =>
          request
            ? Promise.resolve(request)
            : Promise.reject(new ApiError('REQUEST_NOT_FOUND', 404)),
        ),
      cancel: vi
        .fn()
        .mockResolvedValue(seatRequest('cancelled', { cancelledAt: '2099-01-14T21:10:00.000Z' })),
    };
    showError = vi.fn().mockResolvedValue(undefined);
    showSuccess = vi.fn().mockResolvedValue(undefined);
    showInfo = vi.fn().mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      imports: [PassengerRequestDetailPage],
      providers: [
        provideAppTransloco(),
        provideCatalogsForTests(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: SeatRequestsService, useValue: requests },
        {
          provide: TripsService,
          useValue: {
            getTrip: vi
              .fn()
              .mockImplementation(() =>
                trip instanceof Error ? Promise.reject(trip) : Promise.resolve(trip),
              ),
            // Sin ruta: el mapa no se pinta (Leaflet no está en las pruebas)
            getRoute: vi.fn().mockRejectedValue(new Error('no route')),
          },
        },
        { provide: AvatarsService, useValue: { getGraphic: () => Promise.resolve(null) } },
        { provide: ToastService, useValue: { showError, showSuccess, showInfo } },
        {
          provide: TripLiveShareService,
          useValue: {
            start: vi.fn().mockResolvedValue('https://carpooling.example/seguir/tok1'),
          },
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
          provide: TripReviewsService,
          useValue: {
            listGiven: vi.fn().mockResolvedValue([]),
            listPending: vi
              .fn()
              .mockResolvedValue([{ trip: { id: 't1' }, targets: [{ id: 'd1' }] }]),
          },
        },
        {
          provide: ModalController,
          useValue: {
            create: vi.fn().mockResolvedValue({
              present: vi.fn().mockResolvedValue(undefined),
              onWillDismiss: vi.fn().mockResolvedValue({ data: { reported: true } }),
            }),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(PassengerRequestDetailPage);
    fixture.componentRef.setInput('id', 'r1');
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const actions = () =>
    fixture.debugElement.query(By.directive(PassengerRequestActions))
      .componentInstance as PassengerRequestActions;
  const route = () =>
    fixture.debugElement.query(By.directive(PassengerRequestRoute))
      .componentInstance as PassengerRequestRoute;

  it('shows a pending request: who decides, its progress, the route and the cost of cancelling', async () => {
    const root = await render();

    expect(root.textContent).toContain('Tu solicitud está en manos de Lucía.');
    expect(root.querySelector('app-passenger-progress')?.textContent).toContain('Solicitada');
    expect(root.textContent).toContain('Calle Profesor Mulián, 29');
    expect(root.textContent).toContain('Seat Ibiza');
    expect(root.textContent).not.toContain('1234BCD');
    // Sin hora de recogida hasta decidir el cálculo con varios pasajeros
    expect(root.textContent).not.toContain('Hora de recogida');
    expect(root.textContent).toContain('Puedes cancelarla sin penalización.');
    expect(root.textContent).toContain('Cancelar solicitud');
    expect(root.querySelector('.passenger-route__chat-btn')).toBeNull();
  });

  it('shows an accepted request with the plate, the chat and the code from 10 min before', async () => {
    const root = await render(seatRequest('accepted', { answeredAt: '2099-01-14T21:30:00.000Z' }), {
      ...TRIP,
      status: 'confirmed',
    });

    expect(root.textContent).toContain('Tienes plaza en el coche de Lucía.');
    expect(root.textContent).toContain('1234BCD');
    expect(root.textContent).toContain('Cancelar mi plaza');
    expect(root.querySelector('.passenger-route__chat-btn')).not.toBeNull();
    expect(root.querySelector('.passenger-route__chat-btn')?.getAttribute('title')).toBe(
      'Escribir a Lucía',
    );
    expect(root.querySelector('.passenger-route__call-btn')).not.toBeNull();
    expect(root.textContent).toContain('Verás el código 10 minutos antes de la salida');
  });

  it('keeps the status and, under its steps, the pickup code in the route card', async () => {
    const root = await render(seatRequest('accepted', { answeredAt: '2099-01-14T21:30:00.000Z' }), {
      ...TRIP,
      status: 'confirmed',
    });

    const top = root.querySelector('app-passenger-request-route .passenger-detail__top');
    const status = top?.querySelector('.passenger-detail__status');
    const code = top?.querySelector('.passenger-detail__board-code');
    expect(status).not.toBeNull();
    expect(code?.textContent).toContain('Código de recogida');
    // El código va después del estado y sus pasos
    expect(status?.compareDocumentPosition(code as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // La matrícula, como placa, en la fila del coche
    expect(root.querySelector('.passenger-route__vehicle app-license-plate')).not.toBeNull();
    // El correo del conductor, en su fila de «Conductor y coche»
    expect(root.querySelector('.passenger-route__contact app-participant-email')).not.toBeNull();
    // La seguridad, en su propia tarjeta con su título
    expect(root.querySelector('.passenger-detail__safety ion-card-title')?.textContent).toContain(
      'Viaje y seguridad',
    );
  });

  it('has no pickup code nor plate while the request is pending', async () => {
    const root = await render(seatRequest('pending'));

    expect(root.querySelector('.passenger-detail__board-code')).toBeNull();
    expect(root.querySelector('app-license-plate')).toBeNull();
    expect(root.querySelector('app-participant-email')).toBeNull();
    expect(root.querySelector('.passenger-detail__top .passenger-detail__status')).not.toBeNull();
  });

  it('sends a started trip to its live screen instead of showing the map here', async () => {
    const root = await render(seatRequest('accepted'), { ...TRIP, status: 'in_progress' });

    expect(root.querySelector('app-live-trip-map')).toBeNull();
    expect(root.textContent).toContain('Lucía ha empezado el viaje');
    expect(
      root.querySelector('[aria-label="Seguir en directo: abre el viaje en curso"]'),
    ).not.toBeNull();
    expect(
      root.querySelector('[aria-label="Reportar: bajarme y registrar una incidencia"]'),
    ).not.toBeNull();
  });

  it('opens the incident window and goes back to Tus viajes once reported', async () => {
    await render(seatRequest('accepted'), { ...TRIP, status: 'in_progress' });
    const navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    await actions().openIncidentModal();

    expect(TestBed.inject(ModalController).create).toHaveBeenCalled();
    expect(showSuccess).toHaveBeenCalledWith('Incidencia registrada. Tu plaza ha sido cancelada.');
    expect(navigateSpy).toHaveBeenCalledWith('/tabs/trips');
  });

  it('puts on top the card to find another trip when the driver just cancelled', async () => {
    const root = await render(
      seatRequest('cancelled', {
        rejectionReason: 'trip_cancelled',
        cancelledAt: new Date().toISOString(),
      }),
      { ...TRIP, status: 'cancelled' },
    );

    const card = root.querySelector('app-relocation-card');
    expect(card?.textContent).toContain('Buscar otro viaje ahora');
    // En escritorio, arriba de la columna de la derecha, antes de «Conductor y
    // coche», y sin el botón de abajo
    expect(card?.parentElement?.classList.contains('passenger-detail__aside')).toBe(true);
    expect(card?.nextElementSibling?.querySelector('[part="driver"]')).not.toBeNull();
    expect(root.querySelector('app-passenger-request-actions')?.textContent ?? '').not.toContain(
      'Buscar otro viaje',
    );
  });

  it('puts the card first on a phone, before «Tu recorrido»', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const root = await render(
      seatRequest('cancelled', {
        rejectionReason: 'trip_cancelled',
        cancelledAt: new Date().toISOString(),
      }),
      { ...TRIP, status: 'cancelled' },
    );

    const card = root.querySelector('app-relocation-card');
    expect(card?.nextElementSibling?.tagName.toLowerCase()).toBe('app-passenger-request-route');
    vi.unstubAllGlobals();
  });

  // Dejó el viaje porque el conductor llegaba tarde y el viaje terminó sin él
  it('does not call leaving a late driver a cancellation nor a finished trip', async () => {
    const root = await render(
      seatRequest('cancelled', {
        rejectionReason: 'driver_delayed',
        cancelledAt: new Date().toISOString(),
      }),
      { ...TRIP, status: 'finished' },
    );

    expect(root.querySelector('app-relocation-card')).not.toBeNull();
    expect(root.textContent).not.toContain('La solicitud está cancelada');
    expect(root.textContent).not.toContain('Este viaje ya terminó');
    expect(fixture.componentInstance.roleKey()).toBe('labels.role.wasRiding');
  });

  it('says the passenger left a late driver once the card is gone', async () => {
    const root = await render(
      seatRequest('cancelled', {
        rejectionReason: 'driver_delayed',
        cancelledAt: new Date(Date.now() - 31 * 60_000).toISOString(),
      }),
      { ...TRIP, status: 'finished' },
    );

    expect(root.querySelector('.notice--danger')).toBeNull();
    expect(root.textContent).toContain('Dejaste el viaje.');
    expect(root.textContent).toContain('Dejaste este viaje porque tu conductor llegaba tarde.');
  });

  it('no longer offers the card 30 min after the driver cancelled', async () => {
    const root = await render(
      seatRequest('cancelled', {
        rejectionReason: 'trip_cancelled',
        cancelledAt: new Date(Date.now() - 31 * 60_000).toISOString(),
      }),
      { ...TRIP, status: 'cancelled' },
    );

    expect(root.querySelector('app-relocation-card')).toBeNull();
    expect(root.textContent).toContain('Buscar otro viaje');
    expect(root.textContent).not.toContain('prioridad');
  });

  it('offers to search another trip after a rejection, keeping the route and the time', async () => {
    const root = await render(seatRequest('rejected', { answeredAt: '2099-01-14T21:30:00.000Z' }));

    expect(root.textContent).toContain('Lucía no pudo aceptar tu solicitud.');
    expect(root.textContent).toContain('Buscar otro viaje');
    vi.spyOn(TestBed.inject(PlacesService), 'loadParkings').mockResolvedValue(undefined);
    const setSpy = vi.spyOn(TestBed.inject(TripSearchStateService), 'set');
    const navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    await actions().handleSearchAnother();

    expect(setSpy).toHaveBeenCalledWith(
      expect.objectContaining({ direction: 'to-campus', seats: 1 }),
    );
    expect(navigateSpy).toHaveBeenCalledWith('/tabs/search');
  });

  it('cancels an accepted seat after confirming it', async () => {
    await render(seatRequest('accepted'), { ...TRIP, status: 'confirmed' });
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);

    await actions().handleCancel();

    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({
        header: '¿Cancelar tu plaza confirmada?',
        confirmText: 'Confirmar cancelación',
      }),
    );
    expect(requests['cancel']).toHaveBeenCalledWith('r1');
    expect(showSuccess).toHaveBeenCalledWith('Plaza cancelada.');
  });

  it('cancels a pending request only after confirming it and shows it cancelled', async () => {
    await render();
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);

    await actions().handleCancel();
    expect(requests['cancel']).not.toHaveBeenCalled();

    ask.mockResolvedValue(true);
    await actions().handleCancel();
    fixture.detectChanges();

    expect(ask).toHaveBeenLastCalledWith({
      header: '¿Cancelar la solicitud?',
      message: 'Lucía dejará de verla. Puedes volver a solicitar si sigue habiendo plazas.',
      confirmText: 'Confirmar cancelación',
      cancelText: 'Mantener solicitud',
    });
    expect(showSuccess).toHaveBeenCalledWith('Solicitud cancelada.');
    expect(fixture.componentInstance.request()?.status).toBe('cancelled');
  });

  it('says it when the request is not mine or the trip cannot be loaded', async () => {
    const root = await render(null);
    expect(root.textContent).toContain('No encontramos esta solicitud');

    TestBed.resetTestingModule();
    const other = await render(seatRequest('pending'), new Error('unavailable'));
    expect(other.textContent).toContain('No pudimos cargar el viaje');
    expect(showError).not.toHaveBeenCalled();
  });

  it('shows the error when cancelling fails', async () => {
    await render();
    requests['cancel'].mockRejectedValue(new Error('down'));
    vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);

    await actions().handleCancel();

    expect(showError).toHaveBeenCalled();
    expect(actions().isCancelling()).toBe(false);
  });

  it('calls the driver with the trip in progress, and explains why not before', async () => {
    await render(seatRequest('accepted'), { ...TRIP, status: 'in_progress' });
    const openPhone = vi
      .spyOn(TestBed.inject(TripCallService), 'openPhone')
      .mockImplementation(() => undefined);

    route().handleCallDriver();
    expect(openPhone).toHaveBeenCalledWith('+34600111222');

    TestBed.resetTestingModule();
    await render(seatRequest('accepted'), { ...TRIP, status: 'confirmed' });
    route().handleCallDriver();
    expect(showInfo).toHaveBeenCalledWith('Solo se puede llamar con el viaje en curso.');
  });

  it('stops offering to cancel once the pending request expires (refreshed on enter)', async () => {
    const root = await render(seatRequest('pending'));
    expect(root.textContent).toContain('Cancelar solicitud');

    requests['getMine'].mockResolvedValue(seatRequest('expired'));
    fixture.componentInstance.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    // El botón sigue, desactivado y con su motivo
    expect(actions().canCancel()).toBe(false);
    expect(root.textContent).toContain('Esta solicitud caducó antes de la salida.');
    expect(root.textContent).toContain('las solicitudes se cierran 10 minutos antes de la salida');
  });

  it('checks a pending request every 30 s while it is on screen', async () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    try {
      await render(seatRequest('pending'));
      // El último de 30 s (el primero es el reloj del código de recogida)
      const refresh = setIntervalSpy.mock.calls.filter(([, delay]) => delay === 30_000).at(-1)?.[0];
      const calls = requests['getMine'].mock.calls.length;

      (refresh as () => void)();
      await fixture.whenStable();

      expect(requests['getMine'].mock.calls).toHaveLength(calls + 1);
    } finally {
      setIntervalSpy.mockRestore();
    }
  });

  it('says it in the past and lets the passenger review the driver once the trip ended', async () => {
    const finishedAt = new Date().toISOString();
    const root = await render(seatRequest('accepted'), { ...TRIP, status: 'finished', finishedAt });

    expect(fixture.componentInstance.statusLabel()).toBeTruthy();
    expect(root.querySelector('app-trip-review-card')?.textContent).toContain(
      '¿Qué tal con Lucía?',
    );
    // Las acciones: solo por qué (sin el botón de cancelar desactivado) y,
    // debajo, reportar el viaje
    const card = root.querySelector('app-passenger-request-actions');
    expect(card?.querySelector('.notice')?.textContent?.trim()).toBe('Este viaje ya terminó.');
    expect(card?.querySelectorAll('ion-button')).toHaveLength(0);
    expect(card?.querySelector('app-after-trip-report')?.textContent).toContain('¿Algo fue mal?');
  });

  it('does not offer to report a trip the passenger did not take', async () => {
    const root = await render(seatRequest('cancelled'), { ...TRIP, status: 'finished' });

    expect(root.querySelector('app-after-trip-report')).toBeNull();
  });

  it('lets the passenger review the driver once off the car, with the trip still going', async () => {
    const root = await render(seatRequest('completed'), { ...TRIP, status: 'in_progress' });

    expect(fixture.componentInstance.roleKey()).toBe('request.travelled');
    expect(root.querySelector('app-trip-review-card')?.textContent).toContain(
      '¿Qué tal con Lucía?',
    );
  });

  it('says when the system closed the seat', async () => {
    const root = await render(seatRequest('completed', { droppedOffBy: 'system' }), {
      ...TRIP,
      status: 'finished',
    });

    expect(root.textContent).toContain('Lo cerramos automáticamente una hora después');
  });

  it('shares the trip with the driver, the car and the plate', async () => {
    await render(seatRequest('accepted'));
    const share = vi.spyOn(TestBed.inject(TripShareService), 'share').mockResolvedValue('shared');

    await fixture.componentInstance.handleShare(seatRequest('accepted'), {
      ...TRIP,
      status: 'confirmed',
    });
    await fixture.componentInstance.handleShare(seatRequest('accepted', { vehiclePlate: null }), {
      ...TRIP,
      vehicle: null,
    });

    const [first, second] = share.mock.calls.map(([content]) => content.text);
    expect(first).toContain('Lucía');
    expect(first).toContain('1234BCD');
    expect(second).not.toContain('1234BCD');
    expect(share.mock.calls[0][0].url).toBe('https://carpooling.example/seguir/tok1');
    expect(share.mock.calls[1][0].url).toBeUndefined();
  });

  it('covers when(), board code visibility without trip, lifecycle hooks, and liveShare error', async () => {
    await render(seatRequest('accepted'), { ...TRIP, status: 'confirmed' });
    const page = fixture.componentInstance;

    expect(page.when()).toContain('·');
    expect(page.statusKind()).toBe('accepted');

    page.ionViewDidEnter();
    expect(page.isPageVisible()).toBe(true);
    page.ionViewWillLeave();
    expect(page.isPageVisible()).toBe(false);
    page.ionViewDidLeave();
    expect(page.isPageVisible()).toBe(false);

    // liveShare.start failure falls back to sharing without url
    vi.spyOn(TestBed.inject(TripLiveShareService), 'start').mockRejectedValueOnce(
      new Error('fail'),
    );
    const share = vi.spyOn(TestBed.inject(TripShareService), 'share').mockResolvedValue('shared');
    await page.handleShare(seatRequest('accepted'), { ...TRIP, status: 'confirmed' });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: undefined }));

    // Null trip/request fallbacks
    page.tripResource.set(undefined as never);
    expect(page.isBoardCodeVisible()).toBe(false);
    expect(page.when()).toBe('');
    expect(page.statusLabel()).toBe('');
    expect(page.statusKind()).toBe('neutral');

    page.requestResource.set(undefined as never);
    page.ionViewWillEnter();
    expect(page.isPageVisible()).toBe(true);
  });
});
