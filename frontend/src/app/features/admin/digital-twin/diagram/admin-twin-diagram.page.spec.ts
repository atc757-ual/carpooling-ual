import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { ApiError } from '../../../../core/models/api-error.model';
import { DigitalTwinState, TripTwinState } from '../../../../core/models/digital-twin.model';
import { AdminOverviewService } from '../../../../core/services/admin/admin-overview.service';
import { AdminTripsService } from '../../../../core/services/admin/admin-trips.service';
import { AdminTwinDiagramPage } from './admin-twin-diagram.page';

const TRIP_ID = '3f2a9c1d-0000-4000-8000-000000000001';
const ORIGIN = { type: 'Point' as const, coordinates: [-2.46, 36.83] as [number, number] };
const CAMPUS = { type: 'Point' as const, coordinates: [-2.405, 36.829] as [number, number] };

const TWIN: DigitalTwinState = {
  trips: { published: 4, confirmed: 2, in_progress: 1, finished: 90, cancelled: 5, expired: 1 },
  vehicles: { idle: 20, scheduled: 6, on_trip: 1 },
  users: { active: 120, deactivated: 2, drivers: 30, passengers: 100, inDriverMode: 12 },
  passengersOnBoard: 2,
  isLive: true,
  lastSequence: 1834,
  appliedEvents: 1500,
  duplicateEvents: 1,
  unsupportedEvents: 2,
  lastEventAt: '2026-12-08T09:42:03.000Z',
  syncedAt: new Date().toISOString(),
  lag: { samples: 3, lastMs: 140, p95Ms: 310, maxMs: 310, recentMs: [310, 120, 140] },
  activity: {
    startedAt: '2026-12-08T09:00:00.000Z',
    delayNotices: 1,
    seatsReleased: 0,
    recent: [
      {
        at: '2026-12-08T09:42:03.000Z',
        sequence: null,
        type: 'trip_delayed',
        tripId: TRIP_ID,
        twins: ['trip'],
        action: 'delay_notice',
        count: 1,
      },
      {
        at: '2026-12-08T09:42:02.000Z',
        sequence: 1834,
        type: 'trip.position_updated',
        tripId: TRIP_ID,
        twins: ['trip', 'vehicle'],
        action: null,
        count: null,
      },
    ],
  },
};

const TRIP_TWIN: TripTwinState = {
  id: TRIP_ID,
  status: 'in_progress',
  departureAt: '2026-12-08T09:30:00.000Z',
  offeredSeats: 3,
  availableSeats: 1,
  passengersOnBoard: 1,
  position: ORIGIN,
  positionAt: '2026-12-08T09:42:00.000Z',
  route: {
    origin: ORIGIN,
    destination: CAMPUS,
    stops: [],
    pickups: [
      { requestId: 'r-1', point: ORIGIN, pickupAt: '2026-12-08T09:35:00.000Z', isBoarded: true },
      { requestId: 'r-2', point: CAMPUS, pickupAt: '2026-12-08T09:45:00.000Z', isBoarded: false },
    ],
    track: null,
    trackPoints: 1,
    travelledKm: 0,
  },
  pickupEstimates: [
    {
      requestId: 'r-2',
      pickupAt: '2026-12-08T09:45:00.000Z',
      estimatedAt: '2026-12-08T09:52:00.000Z',
      delayMin: 7,
    },
  ],
  delayThresholdMin: 5,
  updatedAt: '2026-12-08T09:42:00.000Z',
};

const TRIP_ROW = {
  id: TRIP_ID,
  href: `/api/admin/trips/${TRIP_ID}`,
  code: 'VJ-0042',
  status: 'in_progress' as const,
  departureAt: '2026-12-08T09:30:00.000Z',
  originName: 'Aguadulce',
  destinationName: 'Parking Norte',
  driver: { id: 'd-1', name: 'Ana' },
  offeredSeats: 3,
  availableSeats: 1,
  requests: { pending: 0, accepted: 2 },
};

describe('AdminTwinDiagramPage', () => {
  let fixture: ComponentFixture<AdminTwinDiagramPage>;
  const digitalTwin = vi.fn();
  const tripTwin = vi.fn();
  const list = vi.fn();

  async function render(trip?: string): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminTwinDiagramPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: AdminOverviewService, useValue: { digitalTwin, tripTwin } },
        { provide: AdminTripsService, useValue: { list } },
      ],
    });
    fixture = TestBed.createComponent(AdminTwinDiagramPage);
    if (trip) {
      fixture.componentRef.setInput('trip', trip);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function loop(root: HTMLElement): HTMLElement {
    return root.querySelector('.loop') as HTMLElement;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    digitalTwin.mockResolvedValue(TWIN);
    tripTwin.mockResolvedValue(TRIP_TWIN);
    list.mockResolvedValue({ items: [TRIP_ROW], total: 1 });
  });

  afterEach(() => fixture?.destroy());

  it('draws the loop of the twin with its live figures', async () => {
    const root = await render();

    expect(root.querySelector('.diagram__sync')?.textContent).toContain('En vivo');
    const text = loop(root).textContent ?? '';
    expect(text).toContain('nº 1834');
    expect(text).toContain('140 ms (p95 310 ms)');
    expect(text).toContain('3 descartados');
    expect(text).toContain('6 próximos');
    expect(text).toContain('1 avisos de retraso');
    expect(root.querySelector('.lag__summary')?.textContent).toContain('dentro del objetivo');
    expect(root.querySelector('.lag__chart')).not.toBeNull();
  });

  it('lists what the twin did, the actions marked', async () => {
    const root = await render();

    const lines = root.querySelectorAll('.diagram__line');
    expect(lines).toHaveLength(2);
    expect(lines[0].classList).toContain('diagram__line--action');
    expect(lines[0].textContent).toContain('Aviso de retraso');
    expect(root.querySelector('[aria-live="polite"]')?.textContent).toContain('Aviso de retraso');
  });

  it('says it is waiting when nothing has happened since the start', async () => {
    digitalTwin.mockResolvedValue({ ...TWIN, activity: { ...TWIN.activity, recent: [] } });
    list.mockResolvedValue({ items: [], total: 0 });
    const root = await render();

    expect(root.querySelector('.diagram__sync')?.textContent).toContain('en espera de eventos');
    expect(root.textContent).toContain('Nada desde que arrancó el servidor.');
    expect(root.textContent).toContain('Ninguno ahora.');
  });

  it('lights up the way of a new event and of a new action', async () => {
    const root = await render();
    const page = fixture.componentInstance;

    page.twin.set({ ...TWIN, lastSequence: 1835 });
    fixture.detectChanges();
    expect(loop(root).classList).toContain('loop--event');

    page.twin.set({
      ...TWIN,
      lastSequence: 1835,
      activity: { ...TWIN.activity, seatsReleased: 1 },
    });
    fixture.detectChanges();
    expect(loop(root).classList).toContain('loop--action');
    expect(root.querySelector('.loop__twin--active')?.textContent).toContain('Viajes');
  });

  it('opens a trip in progress from the list', async () => {
    const root = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    (root.querySelector('.diagram__trip') as HTMLElement).click();

    expect(navigate).toHaveBeenCalledWith(['/admin/digital-twin/diagram'], {
      queryParams: { trip: TRIP_ID },
    });
  });

  it('shows what the twin estimates of the trip chosen', async () => {
    const root = await render(TRIP_ID);

    expect(tripTwin).toHaveBeenCalledWith(TRIP_ID);
    expect(root.querySelector('.twin__card-title')?.textContent).toContain(
      'VJ-0042 · Aguadulce → Parking Norte',
    );
    expect(root.querySelector('app-trip-route-map')).not.toBeNull();
    const pickups = root.querySelectorAll('.trip-view__pickup');
    expect(pickups).toHaveLength(1);
    expect(pickups[0].textContent).toContain('Recogida 2');
    expect(pickups[0].textContent).toContain('7 min tarde');
    expect(pickups[0].textContent).toContain('El gemelo avisa al pasajero');
    expect(root.querySelector('.trip-view__hint')?.textContent).toContain('1 ya a bordo');
  });

  it('tells a closed trip has forgotten its route', async () => {
    tripTwin.mockResolvedValue({
      ...TRIP_TWIN,
      status: 'finished',
      route: { ...TRIP_TWIN.route, origin: null },
      pickupEstimates: [],
    });
    const root = await render(TRIP_ID);

    expect(root.querySelector('app-trip-route-map')).toBeNull();
    expect(root.textContent).toContain('El viaje está cerrado');
    expect(root.textContent).toContain('Solo estima con el viaje en curso.');
  });

  it('shows the error of the twin', async () => {
    digitalTwin.mockRejectedValue(new ApiError('INTERNAL_ERROR', 500));
    const root = await render();

    expect(root.querySelector('.notice--danger')).not.toBeNull();
    expect(root.querySelector('.loop')).toBeNull();
  });
});
