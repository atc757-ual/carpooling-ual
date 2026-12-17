import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { provideAppTransloco } from '../../../../../core/i18n/testing-transloco';
import { ApiError } from '../../../../../core/models/api-error.model';
import { TripTwinState } from '../../../../../core/models/digital-twin.model';
import { AdminOverviewService } from '../../../../../core/services/admin/admin-overview.service';
import { TwinTripModal } from './twin-trip-modal';

const TRIP_ID = '3f2a9c1d-0000-4000-8000-000000000001';
const ORIGIN = { type: 'Point' as const, coordinates: [-2.46, 36.83] as [number, number] };
const CAMPUS = { type: 'Point' as const, coordinates: [-2.405, 36.829] as [number, number] };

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

describe('TwinTripModal', () => {
  let fixture: ComponentFixture<TwinTripModal>;
  const tripTwin = vi.fn();
  const dismiss = vi.fn();

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [TwinTripModal],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        { provide: AdminOverviewService, useValue: { tripTwin } },
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    fixture = TestBed.createComponent(TwinTripModal);
    fixture.componentInstance.tripId = TRIP_ID;
    fixture.componentInstance.title = 'VJ-0042 · Aguadulce → Parking Norte';
    for (let round = 0; round < 3; round++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    tripTwin.mockResolvedValue(TRIP_TWIN);
  });

  afterEach(() => fixture?.destroy());

  it('shows what the twin estimates of the trip chosen', async () => {
    const root = await render();

    expect(tripTwin).toHaveBeenCalledWith(TRIP_ID);
    expect(root.querySelector('ion-title')?.textContent).toContain(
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
    const root = await render();

    expect(root.querySelector('app-trip-route-map')).toBeNull();
    expect(root.textContent).toContain('El viaje está cerrado');
    expect(root.textContent).toContain('Solo estima con el viaje en curso.');
  });

  it('refreshes the estimate every 2 seconds and stops when closed', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      await render();
      expect(tripTwin).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(2100);
      // reload() solo marca el resource: la carga sale en la siguiente
      // detección de cambios, que con carga en la máquina aún no ha pasado
      fixture.detectChanges();
      await fixture.whenStable();
      expect(tripTwin).toHaveBeenCalledTimes(2);

      fixture.destroy();
      await vi.advanceTimersByTimeAsync(4200);
      expect(tripTwin).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the error of the twin and closes', async () => {
    tripTwin.mockRejectedValue(new ApiError('INTERNAL_ERROR', 500));
    const root = await render();

    expect(root.querySelector('.notice--danger')).not.toBeNull();
    await fixture.componentInstance.handleClose();
    expect(dismiss).toHaveBeenCalled();
  });
});
