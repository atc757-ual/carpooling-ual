import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { DriverDelayNotice } from './driver-delay-notice';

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
        { provide: SeatRequestsService, useValue: { driverDelay, leaveDelayed } },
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
    expect(root.textContent).toContain('Buscar otro viaje');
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
