import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { Trip } from '../../../../core/models/driver.model';
import { RelocationOptions } from '../../../../core/models/relocation.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { TripMatch } from '../../../../core/models/trip-match.model';
import { PlacesService } from '../../../../core/services/places/places.service';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { TripsService } from '../../../../core/services/trips/trips.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { TripSearchStateService } from '../../../matching/trip-search-state.service';
import { DELAY_REFRESH_MS } from '../delay-refresh';
import { alternativesOf, DelayAlternatives } from './delay-alternatives';

const HOME = { type: 'Point', coordinates: [-2.46, 36.84] } as const;
const CAMPUS = { type: 'Point', coordinates: [-2.4058, 36.8297] } as const;
const SEAT = {
  id: 'r1',
  status: 'accepted',
  seats: 1,
  direction: 'to-campus',
  pickupLocation: HOME,
  pickupName: 'Avenida de la Estación',
  trip: { id: 't1' },
} as SeatRequest;
const LATE_TRIP = {
  id: 't1',
  status: 'in_progress',
  departureAt: '2026-12-16T07:30:00Z',
  origin: HOME,
  destination: CAMPUS,
  originName: 'Almería',
  driver: { name: 'Dani Ruiz' },
} as unknown as Trip;

function match(id: string, driver: string, departureAt: string): TripMatch {
  return {
    id,
    driver: { id: `d-${id}`, name: driver },
    departureAt,
    availableSeats: 2,
    stop: null,
  } as unknown as TripMatch;
}

const OPTIONS: RelocationOptions = {
  exactMatch: match('t2', 'Luis Gil', '2026-12-16T07:45:00Z'),
  matches: [match('t3', 'Ana Mora', '2026-12-16T07:50:00Z')],
  sameDayMatches: [
    match('t4', 'Eva Sanz', '2026-12-16T09:00:00Z'),
    match('t5', 'Flor Díaz', '2026-12-16T10:00:00Z'),
  ],
};

describe('DelayAlternatives', () => {
  let fixture: ComponentFixture<DelayAlternatives>;
  let request: ReturnType<typeof vi.fn>;
  let listMine: ReturnType<typeof vi.fn>;
  let showSuccess: ReturnType<typeof vi.fn>;
  let setSearch: ReturnType<typeof vi.fn>;
  let showError: ReturnType<typeof vi.fn>;

  async function render(mine: SeatRequest[] = []): Promise<HTMLElement> {
    request = vi.fn().mockResolvedValue({ id: 'new', status: 'pending', trip: { id: 't2' } });
    listMine = vi.fn().mockResolvedValue(mine);
    showSuccess = vi.fn().mockResolvedValue(undefined);
    setSearch = vi.fn();
    showError = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [DelayAlternatives],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        {
          provide: SeatRequestsService,
          useValue: { relocationOptions: vi.fn().mockResolvedValue(OPTIONS), listMine, request },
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
          provide: PlacesService,
          useValue: { loadParkings: vi.fn().mockResolvedValue(undefined), parkings: () => [] },
        },
        { provide: TripSearchStateService, useValue: { set: setSearch } },
        { provide: ToastService, useValue: { showSuccess, showError } },
      ],
    });
    fixture = TestBed.createComponent(DelayAlternatives);
    fixture.componentRef.setInput('request', SEAT);
    fixture.componentRef.setInput('trip', LATE_TRIP);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  async function open(root: HTMLElement): Promise<void> {
    root.querySelector<HTMLElement>('.delay-alternatives__toggle')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('orders the alternatives: the exact one, the ones on time, then the rest of the day', () => {
    expect(alternativesOf(OPTIONS).map(({ id }) => id)).toEqual(['t2', 't3', 't4', 't5']);
  });

  it('starts folded, saying how many there are, and opens on tap', async () => {
    const root = await render();
    const toggle = root.querySelector('.delay-alternatives__toggle');

    expect(toggle?.textContent).toContain('Ver otros viajes (4)');
    // Ionic pasa los aria-* iniciales a su botón interno; los cambios, al anfitrión
    expect(toggle?.getAttribute('aria-expanded')).not.toBe('true');
    expect(root.querySelector('.delay-alternatives__list')).toBeNull();

    await open(root);

    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    const rows = root.querySelectorAll('.delay-alternatives__item');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Luis');
    // Ionic lo pasa a su botón interno
    const requestButton = rows[0].querySelector('ion-button');
    expect(
      requestButton?.getAttribute('aria-label') ??
        requestButton?.shadowRoot?.querySelector('button')?.getAttribute('aria-label'),
    ).toMatch(/^Pedir plaza a Luis, que sale a las \d{2}:\d{2}$/);
    expect(root.textContent).toContain('Ver los 4 en Resultados');
  });

  it('requests a seat replacing the delayed one and keeps it while waiting', async () => {
    const root = await render();
    await open(root);
    listMine.mockResolvedValue([
      { id: 'new', status: 'pending', replacesRequestId: 'r1', trip: { id: 't2' } },
    ]);

    await fixture.componentInstance.handleRequest(OPTIONS.exactMatch as TripMatch);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(request).toHaveBeenCalledWith('t2', 1, {
      pickup: {
        direction: 'to-campus',
        location: { type: 'Point', coordinates: HOME.coordinates },
        name: 'Avenida de la Estación',
      },
      replacesRequestId: 'r1',
    });
    expect(showSuccess).toHaveBeenCalledWith(
      'Solicitud enviada a Luis. Mantienes tu plaza hasta que acepte.',
    );
    expect(root.querySelector('.delay-alternatives__waiting')?.textContent).toMatch(
      /Has pedido plaza a Luis, que sale a las \d{2}:\d{2}\. Mantienes tu plaza con Dani hasta que acepte\./,
    );
    expect(root.querySelector('.delay-alternatives__toggle')).toBeNull();
    // El botón pulsado ya no está: el foco, en el texto de espera
    expect(document.activeElement).toBe(root.querySelector('.delay-alternatives__waiting'));
  });

  it('says why when the seat can no longer be swapped, and lets the passenger try again', async () => {
    await render();
    request.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { '@type': 'Error', code: 'REQUEST_NOT_REPLACEABLE', reason: 'x', status: '409' },
      }),
    );

    await fixture.componentInstance.handleRequest(OPTIONS.exactMatch as TripMatch);

    expect(showError).toHaveBeenCalledWith(
      'Ya no puedes cambiar esta plaza por otra: el conductor ya no va con retraso o ya has subido.',
    );
    expect(fixture.componentInstance.requestingId()).toBeNull();
  });

  it('tells the page when the new seat is accepted right away', async () => {
    await render();
    const replaced = vi.fn();
    fixture.componentInstance.replaced.subscribe(replaced);
    request.mockResolvedValue({ id: 'new', status: 'accepted', trip: { id: 't2' } });

    await fixture.componentInstance.handleRequest(OPTIONS.exactMatch as TripMatch);

    expect(replaced).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }));
  });

  it('opens Results with all of them, without giving up the seat', async () => {
    const root = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await open(root);

    await fixture.componentInstance.handleSeeAll();

    expect(setSearch).toHaveBeenCalledWith(
      expect.objectContaining({ relocationRequestId: 'r1', replacesRequestId: 'r1' }),
    );
    expect(navigate).toHaveBeenCalledWith('/tabs/search/results');
  });

  describe('while waiting for the answer', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }));
    afterEach(() => vi.useRealTimers());

    it('asks again and tells the page once the other driver accepts', async () => {
      await render([
        {
          id: 'new',
          status: 'pending',
          replacesRequestId: 'r1',
          trip: { id: 't2' },
        } as SeatRequest,
      ]);
      const replaced = vi.fn();
      fixture.componentInstance.replaced.subscribe(replaced);
      listMine.mockResolvedValue([
        { id: 'new', status: 'accepted', replacesRequestId: 'r1', trip: { id: 't2' } },
      ]);

      await vi.advanceTimersByTimeAsync(DELAY_REFRESH_MS);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(replaced).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }));
    });
  });
});
