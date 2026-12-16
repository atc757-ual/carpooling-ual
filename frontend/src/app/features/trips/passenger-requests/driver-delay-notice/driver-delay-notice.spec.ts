import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { TripsService } from '../../../../core/services/trips/trips.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { DELAY_REFRESH_MS, DriverDelayNotice } from './driver-delay-notice';

const WAITING = { id: 'r1', status: 'accepted', boardedAt: null } as SeatRequest;
const IN_PROGRESS = { id: 't1', status: 'in_progress', driver: { name: 'Dani Ruiz' } } as Trip;

describe('DriverDelayNotice', () => {
  let fixture: ComponentFixture<DriverDelayNotice>;
  let driverDelay: ReturnType<typeof vi.fn>;
  let listMine: ReturnType<typeof vi.fn>;

  async function render({
    canLeave = true,
    request = WAITING,
    trip = IN_PROGRESS,
    mine = [] as SeatRequest[],
  } = {}): Promise<HTMLElement> {
    driverDelay = vi.fn().mockResolvedValue({ canLeave });
    listMine = vi.fn().mockResolvedValue(mine);
    TestBed.configureTestingModule({
      imports: [DriverDelayNotice],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        {
          provide: SeatRequestsService,
          useValue: {
            driverDelay,
            leaveDelayed: vi.fn(),
            relocationOptions: vi
              .fn()
              .mockResolvedValue({ exactMatch: null, matches: [], sameDayMatches: [] }),
            listMine,
          },
        },
        {
          provide: TripsService,
          useValue: {
            getTrip: vi.fn().mockResolvedValue({
              id: 't2',
              departureAt: '2026-12-16T07:45:00Z',
              driver: { name: 'Luis Gil' },
            }),
          },
        },
        {
          provide: ToastService,
          useValue: { showSuccess: vi.fn(), showError: vi.fn() },
        },
      ],
    });
    fixture = TestBed.createComponent(DriverDelayNotice);
    fixture.componentRef.setInput('request', request);
    fixture.componentRef.setInput('trip', trip);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('warns of the delay with a button to see the options', async () => {
    const root = await render();

    expect(driverDelay).toHaveBeenCalledWith('r1');
    expect(root.textContent).toContain('Dani llegará tarde a tu recogida.');
    expect(root.textContent).toContain('Puedes esperar, buscar otro viaje o dejar este.');
    expect(root.querySelector('.driver-delay-notice__options')?.textContent?.trim()).toBe(
      'Opciones',
    );
  });

  it('says it waits for the other driver once a seat was requested elsewhere', async () => {
    const root = await render({
      mine: [
        { id: 'new', status: 'pending', replacesRequestId: 'r1', trip: { id: 't2' } },
      ] as SeatRequest[],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(root.textContent).toMatch(
      /Has pedido plaza a Luis, que sale a las \d{2}:\d{2}\. Mantienes tu plaza con Dani hasta que acepte\./,
    );
    expect(root.textContent).not.toContain('Puedes esperar, buscar otro viaje');
  });

  it('opens the options in a window outside the sheet', async () => {
    await render();
    const requested = vi.fn();
    fixture.componentInstance.optionsRequested.subscribe(requested);

    fixture.componentInstance.handleOptions();

    expect(fixture.componentInstance.isOptionsOpen()).toBe(true);
    expect(requested).not.toHaveBeenCalled();

    fixture.componentInstance.handleOptionsClosed();

    expect(fixture.componentInstance.isOptionsOpen()).toBe(false);
  });

  it('asks the page to show the options in the sheet on mobile', async () => {
    await render();
    fixture.componentRef.setInput('isOptionsInSheet', true);
    const requested = vi.fn();
    fixture.componentInstance.optionsRequested.subscribe(requested);

    fixture.componentInstance.handleOptions();

    expect(requested).toHaveBeenCalled();
    expect(fixture.componentInstance.isOptionsOpen()).toBe(false);
  });

  it('closes the window and tells the page after leaving from the options', async () => {
    await render();
    const left = vi.fn();
    fixture.componentInstance.left.subscribe(left);
    fixture.componentInstance.handleOptions();
    const cancelled = { ...WAITING, status: 'cancelled' } as SeatRequest;

    fixture.componentInstance.handleLeft(cancelled);

    expect(left).toHaveBeenCalledWith(cancelled);
    expect(fixture.componentInstance.isOptionsOpen()).toBe(false);
  });

  it('shows nothing without a delay notice', async () => {
    const root = await render({ canLeave: false });

    expect(root.textContent?.trim()).toBe('');
  });

  it.each([
    ['already on board', { ...WAITING, boardedAt: '2026-11-30T07:40:00Z' }, IN_PROGRESS],
    ['the trip has not started', WAITING, { ...IN_PROGRESS, status: 'confirmed' }],
  ])('does not ask when %s', async (_case, request, trip) => {
    await render({ request: request as SeatRequest, trip: trip as Trip });

    expect(driverDelay).not.toHaveBeenCalled();
  });

  describe('while the passenger waits', () => {
    // Solo el intervalo: whenStable y Ionic siguen con los timers reales
    beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }));
    afterEach(() => vi.useRealTimers());

    async function refresh(): Promise<HTMLElement> {
      await vi.advanceTimersByTimeAsync(DELAY_REFRESH_MS);
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('shows the notice when the delay arrives with the screen open', async () => {
      await render({ canLeave: false });
      driverDelay.mockResolvedValue({ canLeave: true });

      const root = await refresh();

      expect(driverDelay).toHaveBeenCalledTimes(2);
      expect(root.textContent).toContain('Dani llegará tarde a tu recogida.');
    });

    // Una región viva tiene que estar antes de que cambie su contenido para
    // que el lector la anuncie (WCAG 4.1.3)
    it('keeps the live regions in the page before the delay arrives', async () => {
      const root = await render({ canLeave: false });
      const regions = root.querySelectorAll('output');
      expect(regions).toHaveLength(2);
      driverDelay.mockResolvedValue({ canLeave: true });

      await refresh();

      expect(regions[0].isConnected).toBe(true);
      expect(regions[0].textContent).toContain('Dani llegará tarde a tu recogida.');
    });

    it('says so when it cannot check, and checks again on retry', async () => {
      await render({ canLeave: false });
      driverDelay.mockRejectedValue(new Error('offline'));

      let root = await refresh();
      expect(root.textContent).toContain('No hemos podido comprobar si tu conductor llega tarde.');

      driverDelay.mockResolvedValue({ canLeave: true });
      fixture.componentInstance.handleRetry();
      await fixture.whenStable();
      fixture.detectChanges();
      root = fixture.nativeElement as HTMLElement;

      expect(root.textContent).not.toContain('No hemos podido comprobar');
      expect(root.textContent).toContain('Dani llegará tarde a tu recogida.');
    });

    it('stops asking once on board', async () => {
      await render({ canLeave: false });
      fixture.componentRef.setInput('request', { ...WAITING, boardedAt: '2026-11-30T07:40:00Z' });
      fixture.detectChanges();

      await refresh();

      expect(driverDelay).toHaveBeenCalledTimes(1);
    });
  });
});
