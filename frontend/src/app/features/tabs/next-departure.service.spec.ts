import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { setAppLocale } from '../../core/i18n/app-locale';
import { ApiError } from '../../core/models/api-error.model';
import { DriverTrip } from '../../core/models/driver.model';
import { TripsService } from '../../core/services/trips/trips.service';
import { passengerTrip } from '../trips/passenger-trip-card/passenger-trip.testing';
import { NextDepartureService, shortDeparture } from './next-departure.service';

describe('NextDepartureService', () => {
  const listMyTripEntries = vi.fn();
  const getTrip = vi.fn();

  function create(): NextDepartureService {
    TestBed.configureTestingModule({
      providers: [{ provide: TripsService, useValue: { listMyTripEntries, getTrip } }],
    });
    return TestBed.inject(NextDepartureService);
  }

  const driven = (id: string, departureAt: string, status: DriverTrip['status'] = 'published') => ({
    role: 'driver' as const,
    trip: { ...passengerTrip('accepted', status).trip, id, departureAt } as unknown as DriverTrip,
  });

  const page = (...items: unknown[]) => ({ items, total: items.length });

  beforeEach(() => {
    listMyTripEntries.mockReset();
    getTrip.mockReset();
  });

  it('takes the trip that leaves first, with its screen', async () => {
    const service = create();
    listMyTripEntries.mockResolvedValue(
      page(driven('late', '2026-12-15T08:00:00Z'), driven('soon', '2026-12-14T08:00:00Z')),
    );

    await service.refresh();

    expect(listMyTripEntries).toHaveBeenCalledWith('upcoming', 0);
    expect(service.next()).toEqual({
      departureAt: '2026-12-14T08:00:00Z',
      link: '/tabs/trips/published/soon',
    });
  });

  it('counts an accepted seat, but not a pending request', async () => {
    const service = create();
    const accepted = passengerTrip('accepted', 'confirmed');
    const pending = passengerTrip('pending', 'published');
    getTrip.mockResolvedValue(accepted.trip);
    listMyTripEntries.mockResolvedValueOnce(page({ role: 'passenger', request: pending.request }));

    await service.refresh();
    expect(service.next()).toBeNull();
    expect(getTrip).not.toHaveBeenCalled();

    listMyTripEntries.mockResolvedValueOnce(page({ role: 'passenger', request: accepted.request }));
    await service.refresh();
    expect(service.next()).toEqual({
      departureAt: accepted.trip.departureAt,
      link: `/tabs/trips/requests/${accepted.request.id}`,
    });
  });

  it('leaves out the trip in progress', async () => {
    const service = create();
    listMyTripEntries.mockResolvedValue(
      page(
        driven('live', '2026-12-14T07:00:00Z', 'in_progress'),
        driven('next', '2026-12-14T15:00:00Z'),
      ),
    );

    await service.refresh();

    expect(service.next()?.link).toBe('/tabs/trips/published/next');
  });

  it('keeps the last one if the API fails, and does not hide other errors', async () => {
    const service = create();
    listMyTripEntries.mockResolvedValueOnce(page(driven('soon', '2026-12-14T08:00:00Z')));
    await service.refresh();

    listMyTripEntries.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 0));
    await service.refresh();
    expect(service.next()?.link).toBe('/tabs/trips/published/soon');

    listMyTripEntries.mockRejectedValueOnce(new TypeError('boom'));
    await expect(service.refresh()).rejects.toThrow('boom');
  });
});

describe('shortDeparture', () => {
  afterEach(() => setAppLocale('es'));

  // Horas locales: domingo 13/12/2026 a las 10:00
  const now = new Date(2026, 11, 13, 10, 0);
  const at = (day: number, hour: number, minute: number) =>
    new Date(2026, 11, day, hour, minute).toISOString();

  it('says today, the weekday of the next days and only the date further on', () => {
    setAppLocale('es');

    expect(shortDeparture(at(13, 17, 5), now)).toBe('Hoy 17:05');
    expect(shortDeparture(at(14, 7, 40), now)).toBe('Lun 07:40');
    expect(shortDeparture(at(18, 7, 40), now)).toBe('Vie 07:40');
    expect(shortDeparture(at(24, 7, 40), now)).toBe('24 dic');
  });

  it('follows the language of the app', () => {
    setAppLocale('en');

    expect(shortDeparture(at(13, 17, 5), now)).toBe('Today 17:05');
    expect(shortDeparture(at(14, 7, 40), now)).toBe('Mon 07:40');
  });
});
