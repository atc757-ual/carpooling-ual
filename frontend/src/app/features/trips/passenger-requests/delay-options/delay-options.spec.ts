import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { PlacesService } from '../../../../core/services/places/places.service';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { TripsService } from '../../../../core/services/trips/trips.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { TripSearchStateService } from '../../../matching/trip-search-state.service';
import { DelayOptions } from './delay-options';

const WAITING = { id: 'r1', status: 'accepted', boardedAt: null } as SeatRequest;
const LATE_TRIP = { id: 't1', status: 'in_progress', driver: { name: 'Dani Ruiz' } } as Trip;

describe('DelayOptions', () => {
  let fixture: ComponentFixture<DelayOptions>;
  let leaveDelayed: ReturnType<typeof vi.fn>;
  let listMine: ReturnType<typeof vi.fn>;
  let showSuccess: ReturnType<typeof vi.fn>;
  let showError: ReturnType<typeof vi.fn>;

  async function render({
    isInSheet = false,
    mine = [] as SeatRequest[],
  } = {}): Promise<HTMLElement> {
    leaveDelayed = vi.fn().mockResolvedValue({ ...WAITING, status: 'cancelled' });
    listMine = vi.fn().mockResolvedValue(mine);
    showSuccess = vi.fn().mockResolvedValue(undefined);
    showError = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [DelayOptions],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        {
          provide: SeatRequestsService,
          useValue: {
            leaveDelayed,
            listMine,
            relocationOptions: vi
              .fn()
              .mockResolvedValue({ exactMatch: null, matches: [], sameDayMatches: [] }),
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
        { provide: PlacesService, useValue: { loadParkings: vi.fn(), parkings: () => [] } },
        { provide: TripSearchStateService, useValue: { set: vi.fn(), setResults: vi.fn() } },
        { provide: ToastService, useValue: { showSuccess, showError } },
      ],
    });
    fixture = TestBed.createComponent(DelayOptions);
    fixture.componentRef.setInput('request', WAITING);
    fixture.componentRef.setInput('trip', LATE_TRIP);
    fixture.componentRef.setInput('isInSheet', isInSheet);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function headings(root: HTMLElement): string[] {
    return [...root.querySelectorAll('h3')].map((h) => h.textContent?.trim() ?? '');
  }

  it('lists the three options with what each one means', async () => {
    const root = await render();

    expect(headings(root)).toEqual([
      'Esperar a Dani',
      'Pedir plaza en otro viaje',
      'Dejar este viaje',
    ]);
    expect(root.textContent).toContain('Tu plaza sigue reservada. Puedes escribir a Dani.');
    expect(root.textContent).toContain('Mantienes la de Dani hasta que te acepten.');
    expect(root.textContent).toContain('Sin penalización por cancelar tarde.');
    expect(root.querySelector('app-delay-alternatives')).not.toBeNull();
    // Cada sección se nombra por su título
    for (const section of root.querySelectorAll('section')) {
      const id = section.getAttribute('aria-labelledby');
      expect(id && root.querySelector(`#${id}`)).toBeTruthy();
    }
  });

  it('has the window header outside the sheet, and its own focused title in it', async () => {
    let root = await render();
    expect(root.querySelector('app-modal-header')).not.toBeNull();
    expect(root.querySelector('.delay-options__title')).toBeNull();

    TestBed.resetTestingModule();
    root = await render({ isInSheet: true });
    const title = root.querySelector<HTMLElement>('.delay-options__title');

    expect(root.querySelector('app-modal-header')).toBeNull();
    expect(title?.textContent?.trim()).toBe('Opciones');
    expect(document.activeElement).toBe(title);
  });

  it('closes when the passenger chooses to wait', async () => {
    const root = await render();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    const [waitButton] = root.querySelectorAll<HTMLElement>('.delay-options__action');

    waitButton.click();

    expect(waitButton.textContent?.trim()).toBe('Esperar');
    expect(closed).toHaveBeenCalled();
  });

  it('says it waits for the other driver instead of listing trips', async () => {
    const root = await render({
      mine: [
        { id: 'new', status: 'pending', replacesRequestId: 'r1', trip: { id: 't2' } },
      ] as SeatRequest[],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(root.textContent).toMatch(/Has pedido plaza a Luis, que sale a las \d{2}:\d{2}\./);
    expect(root.querySelector('app-delay-alternatives')).toBeNull();
  });

  it('asks to confirm leaving in the same place, focusing the question', async () => {
    const root = await render();

    fixture.componentInstance.handleLeave();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.querySelectorAll('section')).toHaveLength(0);
    expect(root.querySelector('app-modal-header')?.textContent).toContain('¿Dejar este viaje?');
    const question = root.querySelector('.delay-options__confirm-text');
    expect(question?.textContent).toContain('no cuenta como cancelación tardía');
    expect(document.activeElement).toBe(question);
    expect(leaveDelayed).not.toHaveBeenCalled();
  });

  it('closes, keeping the seat, if the passenger decides to wait after all', async () => {
    const root = await render();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    fixture.componentInstance.handleLeave();
    fixture.detectChanges();

    const buttons = root.querySelectorAll<HTMLElement>('.delay-options__actions ion-button');
    buttons[1].click();

    expect(buttons[1].textContent?.trim()).toBe('Esperar');
    expect(closed).toHaveBeenCalled();
    expect(leaveDelayed).not.toHaveBeenCalled();
  });

  it('leaves the trip after confirming and tells the page', async () => {
    await render();
    const left = vi.fn();
    fixture.componentInstance.left.subscribe(left);

    await fixture.componentInstance.handleConfirmLeave();

    expect(leaveDelayed).toHaveBeenCalledWith('r1');
    expect(left).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' }));
    expect(showSuccess).toHaveBeenCalledWith('Has dejado el viaje');
    expect(fixture.componentInstance.isLeaving()).toBe(false);
  });

  it('leaves only once on a double tap', async () => {
    await render();

    await Promise.all([
      fixture.componentInstance.handleConfirmLeave(),
      fixture.componentInstance.handleConfirmLeave(),
    ]);

    expect(leaveDelayed).toHaveBeenCalledTimes(1);
  });

  it('shows the error if leaving fails and keeps the seat', async () => {
    await render();
    const left = vi.fn();
    fixture.componentInstance.left.subscribe(left);
    leaveDelayed.mockRejectedValue(new Error('offline'));

    await fixture.componentInstance.handleConfirmLeave();

    expect(showError).toHaveBeenCalled();
    expect(left).not.toHaveBeenCalled();
    expect(fixture.componentInstance.isLeaving()).toBe(false);
  });
});
