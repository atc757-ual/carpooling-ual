import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { Trip } from '../../../../core/models/driver.model';
import { CampusParking } from '../../../../core/models/place.model';
import { RelocationOptions } from '../../../../core/models/relocation.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { TripMatch } from '../../../../core/models/trip-match.model';
import { PlacesService } from '../../../../core/services/places/places.service';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { TripSearchStateService } from '../../../matching/trip-search-state.service';
import {
  acceptedReplacementOf,
  alternativesOf,
  DelayAlternatives,
  SHOWN_ALTERNATIVES,
} from './delay-alternatives';

const HOME = { type: 'Point', coordinates: [-2.46, 36.84] } as const;
const CAMPUS = { type: 'Point', coordinates: [-2.4058, 36.8297] } as const;
const PARKING: CampusParking = {
  id: 'p4',
  name: 'Parking P4',
  location: { type: 'Point', coordinates: [-2.405, 36.83] },
};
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

function match(id: string, driver: string, departureAt: string, extra = {}): TripMatch {
  return {
    id,
    driver: { id: `d-${id}`, name: driver },
    departureAt,
    arrivalAt: departureAt,
    availableSeats: 2,
    stop: null,
    ...extra,
  } as unknown as TripMatch;
}

const OPTIONS: RelocationOptions = {
  exactMatch: match('t2', 'Luis Gil', '2026-12-16T07:45:00Z', {
    pickupAt: '2026-12-16T07:50:00Z',
    expectedDelayMin: 6,
  }),
  matches: [match('t3', 'Ana Mora', '2026-12-16T07:50:00Z', { availableSeats: 1 })],
  sameDayMatches: [
    match('t4', 'Eva Sanz', '2026-12-16T09:00:00Z'),
    match('t5', 'Flor Díaz', '2026-12-16T10:00:00Z'),
  ],
};

describe('DelayAlternatives', () => {
  let fixture: ComponentFixture<DelayAlternatives>;
  let relocationOptions: ReturnType<typeof vi.fn>;
  let loadParkings: ReturnType<typeof vi.fn>;
  let setSearch: ReturnType<typeof vi.fn>;
  let setResults: ReturnType<typeof vi.fn>;
  let showError: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.spyOn>;

  async function render(options: RelocationOptions = OPTIONS): Promise<HTMLElement> {
    relocationOptions = vi.fn().mockResolvedValue(options);
    loadParkings = vi.fn().mockResolvedValue(undefined);
    setSearch = vi.fn();
    setResults = vi.fn();
    showError = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [DelayAlternatives],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        { provide: SeatRequestsService, useValue: { relocationOptions } },
        { provide: PlacesService, useValue: { loadParkings, parkings: () => [PARKING] } },
        { provide: TripSearchStateService, useValue: { set: setSearch, setResults } },
        { provide: ToastService, useValue: { showError } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(DelayAlternatives);
    fixture.componentRef.setInput('request', SEAT);
    fixture.componentRef.setInput('trip', LATE_TRIP);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('orders the alternatives: the exact one, the ones on time, then the rest of the day', () => {
    expect(alternativesOf(OPTIONS).map(({ id }) => id)).toEqual(['t2', 't3', 't4', 't5']);
  });

  it('finds the accepted seat that replaced the delayed one', () => {
    const requests = [
      { id: 'a', status: 'pending', replacesRequestId: 'r1' },
      { id: 'b', status: 'accepted', replacesRequestId: 'r1' },
    ] as SeatRequest[];

    expect(acceptedReplacementOf(requests, 'r1')?.id).toBe('b');
    expect(acceptedReplacementOf(requests, 'other')).toBeNull();
  });

  it('shows the best ones with who drives, the free seats and the times', async () => {
    const root = await render();

    expect(relocationOptions).toHaveBeenCalledWith('r1');
    const rows = root.querySelectorAll('.delay-alternatives__item');
    expect(rows).toHaveLength(SHOWN_ALTERNATIVES);
    expect(rows[0].textContent).toContain('Luis');
    expect(rows[0].textContent).toContain('2 plazas libres');
    expect(rows[0].textContent).toMatch(/Te recoge a las \d{2}:\d{2} · llegas a las \d{2}:\d{2}/);
    expect(rows[0].textContent).toContain('6');
    expect(rows[1].textContent).toContain('1 plaza libre');
    // Sin hora de recogida: a qué hora sale
    expect(rows[1].textContent).toMatch(/Sale a las \d{2}:\d{2}/);
    expect(root.textContent).toContain('Ver todos los viajes (4)');
  });

  it('says where it picks up when the driver uses stops', async () => {
    await render();
    const atStop = match('t6', 'Gema Ros', '2026-12-16T07:45:00Z', {
      pickupAt: '2026-12-16T07:50:00Z',
      stop: { id: 's1', name: 'Rambla', walkingDistanceM: 200 },
    });

    expect(fixture.componentInstance.startLabel(atStop)).toMatch(
      /^Te recoge en la parada Rambla a las \d{2}:\d{2}$/,
    );
  });

  it('has no link to Results when all of them fit', async () => {
    const root = await render({
      exactMatch: OPTIONS.exactMatch,
      matches: OPTIONS.matches,
      sameDayMatches: [],
    });

    expect(root.querySelectorAll('.delay-alternatives__item')).toHaveLength(2);
    expect(root.textContent).not.toContain('Ver todos los viajes');
  });

  it('says so when there are no other trips', async () => {
    const root = await render({ exactMatch: null, matches: [], sameDayMatches: [] });

    expect(root.textContent).toContain('No hay otros viajes que salgan a tiempo.');
    expect(root.querySelector('ion-list')).toBeNull();
  });

  it('opens the detail of a trip, keeping the seat until the new one is accepted', async () => {
    await render();
    const leaving = vi.fn();
    fixture.componentInstance.leaving.subscribe(leaving);

    await fixture.componentInstance.handleOpen(OPTIONS.exactMatch as TripMatch);

    expect(loadParkings).toHaveBeenCalled();
    expect(setSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: 'to-campus',
        parking: { id: 'p4', name: 'Parking P4' },
        relocationRequestId: 'r1',
        replacesRequestId: 'r1',
      }),
    );
    expect(setResults).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 't2' })]),
    );
    expect(leaving).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/tabs/search/trips/t2');
  });

  it('opens Results with all of them', async () => {
    await render();

    await fixture.componentInstance.handleSeeAll();

    expect(setResults.mock.calls[0][0]).toHaveLength(4);
    expect(navigate).toHaveBeenCalledWith('/tabs/search/results');
  });

  it('stays and says why if the search cannot be prepared', async () => {
    await render();
    const leaving = vi.fn();
    fixture.componentInstance.leaving.subscribe(leaving);
    loadParkings.mockRejectedValue(new Error('offline'));

    await fixture.componentInstance.handleSeeAll();

    expect(showError).toHaveBeenCalled();
    expect(leaving).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});
