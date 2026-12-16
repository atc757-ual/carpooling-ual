import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { TripsService } from '../../../../core/services/trips/trips.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { DELAY_REFRESH_MS, DriverDelayNotice } from './driver-delay-notice';

const WAITING = { id: 'r1', status: 'accepted', boardedAt: null } as SeatRequest;
const IN_PROGRESS = { id: 't1', status: 'in_progress', driver: { name: 'Dani Ruiz' } } as Trip;

describe('DriverDelayNotice', () => {
  let fixture: ComponentFixture<DriverDelayNotice>;
  let driverDelay: ReturnType<typeof vi.fn>;
  let leaveDelayed: ReturnType<typeof vi.fn>;
  let ask: ReturnType<typeof vi.fn>;
  let showError: ReturnType<typeof vi.fn>;

  async function render({
    canLeave = true,
    request = WAITING,
    trip = IN_PROGRESS,
  } = {}): Promise<HTMLElement> {
    driverDelay = vi.fn().mockResolvedValue({ canLeave });
    leaveDelayed = vi.fn().mockResolvedValue({ ...request, status: 'cancelled' });
    ask = vi.fn().mockResolvedValue(true);
    showError = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [DriverDelayNotice],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        {
          provide: SeatRequestsService,
          useValue: {
            driverDelay,
            leaveDelayed,
            relocationOptions: vi
              .fn()
              .mockResolvedValue({ exactMatch: null, matches: [], sameDayMatches: [] }),
            listMine: vi.fn().mockResolvedValue([]),
          },
        },
        { provide: TripsService, useValue: { getTrip: vi.fn() } },
        { provide: ConfirmService, useValue: { ask } },
        {
          provide: ToastService,
          useValue: { showSuccess: vi.fn().mockResolvedValue(undefined), showError },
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

  it('offers to leave the trip when the twin warned of the delay', async () => {
    const root = await render();

    expect(driverDelay).toHaveBeenCalledWith('r1');
    expect(root.textContent).toContain('Dani llegará tarde a tu recogida.');
    expect(root.textContent).toContain('Dejar el viaje');
    // Y, debajo, buscar otro sin soltar la plaza
    expect(root.querySelector('app-delay-alternatives')?.textContent).toContain(
      'Ver otros viajes (0)',
    );
  });

  it('hands the accepted seat that replaced this one to the page', async () => {
    await render();
    const left = vi.fn();
    fixture.componentInstance.left.subscribe(left);
    const accepted = { id: 'r2', status: 'accepted' } as SeatRequest;

    fixture.componentInstance.handleReplaced(accepted);

    expect(left).toHaveBeenCalledWith(accepted);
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
      expect(root.textContent).toContain('Dejar el viaje');
    });

    it('stops asking once on board', async () => {
      await render({ canLeave: false });
      fixture.componentRef.setInput('request', { ...WAITING, boardedAt: '2026-11-30T07:40:00Z' });
      fixture.detectChanges();

      await refresh();

      expect(driverDelay).toHaveBeenCalledTimes(1);
    });
  });

  it('leaves the trip after confirming and tells the page', async () => {
    await render();
    const left = vi.fn();
    fixture.componentInstance.left.subscribe(left);

    await fixture.componentInstance.handleLeave();

    expect(leaveDelayed).toHaveBeenCalledWith('r1');
    expect(left).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' }));
  });

  it('keeps the seat if the passenger decides to wait', async () => {
    await render();
    ask.mockResolvedValue(false);

    await fixture.componentInstance.handleLeave();

    expect(leaveDelayed).not.toHaveBeenCalled();
  });

  it('shows the error if leaving fails', async () => {
    await render();
    leaveDelayed.mockRejectedValue(new Error('offline'));

    await fixture.componentInstance.handleLeave();

    expect(showError).toHaveBeenCalled();
    expect(fixture.componentInstance.isLeaving()).toBe(false);
  });
});
