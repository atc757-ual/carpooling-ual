import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { setAppLocale } from '../../core/i18n/app-locale';
import { ApiError } from '../../core/models/api-error.model';
import { DriverTrip } from '../../core/models/driver.model';
import { AuthService } from '../../core/services/auth/auth.service';
import { MyTripsChangesService } from '../../core/services/trips/my-trips-changes.service';
import { TripsService } from '../../core/services/trips/trips.service';
import { passengerTrip } from '../trips/passenger-trip-card/passenger-trip.testing';
import { NextDepartureService, shortDeparture } from './next-departure.service';

describe('NextDepartureService', () => {
  const listMyTripEntries = vi.fn();
  const getTrip = vi.fn();
  const currentUser = signal<{ id: string } | null>({ id: 'me' });

  function create(): NextDepartureService {
    TestBed.configureTestingModule({
      providers: [
        { provide: TripsService, useValue: { listMyTripEntries, getTrip } },
        { provide: AuthService, useValue: { currentUser } },
      ],
    });
    return TestBed.inject(NextDepartureService);
  }

  // resource() pide en segundo plano: hasta que contesta
  const settle = () => TestBed.inject(ApplicationRef).whenStable();

  const driven = (id: string, departureAt: string, status: DriverTrip['status'] = 'published') => ({
    role: 'driver' as const,
    trip: { ...passengerTrip('accepted', status).trip, id, departureAt } as unknown as DriverTrip,
  });

  const page = (...items: unknown[]) => ({ items, total: items.length });

  beforeEach(() => {
    listMyTripEntries.mockReset();
    getTrip.mockReset();
    currentUser.set({ id: 'me' });
  });

  it('takes the trip that leaves first, with its screen', async () => {
    listMyTripEntries.mockResolvedValue(
      page(driven('late', '2026-12-15T08:00:00Z'), driven('soon', '2026-12-14T08:00:00Z')),
    );
    const service = create();
    expect(service.isKnown()).toBe(false);
    await settle();

    expect(service.isKnown()).toBe(true);
    expect(listMyTripEntries).toHaveBeenCalledWith('upcoming', 0);
    expect(service.next()).toEqual({
      departureAt: '2026-12-14T08:00:00Z',
      link: '/tabs/trips/published/soon',
    });
  });

  it('counts an accepted seat, but not a pending request', async () => {
    const accepted = passengerTrip('accepted', 'confirmed');
    const pending = passengerTrip('pending', 'published');
    getTrip.mockResolvedValue(accepted.trip);
    listMyTripEntries.mockResolvedValueOnce(page({ role: 'passenger', request: pending.request }));
    const service = create();
    await settle();
    expect(service.next()).toBeNull();
    expect(getTrip).not.toHaveBeenCalled();

    listMyTripEntries.mockResolvedValueOnce(page({ role: 'passenger', request: accepted.request }));
    service.refresh();
    await settle();
    expect(service.next()).toEqual({
      departureAt: accepted.trip.departureAt,
      link: `/tabs/trips/requests/${accepted.request.id}`,
    });
  });

  it('leaves out the trip in progress', async () => {
    listMyTripEntries.mockResolvedValue(
      page(
        driven('live', '2026-12-14T07:00:00Z', 'in_progress'),
        driven('next', '2026-12-14T15:00:00Z'),
      ),
    );
    const service = create();
    await settle();

    expect(service.next()?.link).toBe('/tabs/trips/published/next');
  });

  // Publicar un viaje que sale antes que el que había: el coche cambia solo
  it('asks again as soon as the user changes their trips', async () => {
    listMyTripEntries.mockResolvedValueOnce(page(driven('later', '2026-12-20T08:00:00Z')));
    const service = create();
    await settle();
    expect(service.next()?.link).toBe('/tabs/trips/published/later');

    listMyTripEntries.mockResolvedValueOnce(
      page(driven('sooner', '2026-12-14T08:00:00Z'), driven('later', '2026-12-20T08:00:00Z')),
    );
    TestBed.inject(MyTripsChangesService).notify();
    await settle();

    expect(service.next()?.link).toBe('/tabs/trips/published/sooner');
  });

  // Dos cambios seguidos: la respuesta vieja, aunque llegue tarde, no cuenta
  it('keeps the answer to the latest change when an older one answers later', async () => {
    let answerOld: (value: unknown) => void = () => undefined;
    listMyTripEntries
      .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
      .mockResolvedValueOnce(page(driven('new', '2026-12-14T08:00:00Z')));
    const service = create();
    TestBed.tick();
    TestBed.inject(MyTripsChangesService).notify();
    TestBed.tick();
    answerOld(page(driven('old', '2026-12-20T08:00:00Z')));
    await settle();

    expect(service.next()?.link).toBe('/tabs/trips/published/new');
  });

  it('keeps the last one if the API fails', async () => {
    listMyTripEntries.mockResolvedValueOnce(page(driven('soon', '2026-12-14T08:00:00Z')));
    const service = create();
    await settle();

    listMyTripEntries.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 0));
    service.refresh();
    await settle();

    expect(service.next()?.link).toBe('/tabs/trips/published/soon');
  });

  it('keeps the car as it was on an unexpected error', async () => {
    listMyTripEntries.mockResolvedValueOnce(page(driven('soon', '2026-12-14T08:00:00Z')));
    const service = create();
    await settle();

    listMyTripEntries.mockRejectedValueOnce(new TypeError('boom'));
    service.refresh();
    await settle();

    expect(service.next()?.link).toBe('/tabs/trips/published/soon');
  });

  // Si la primera pregunta falla, el coche deja de esperar igualmente
  it('knows there is nothing to show when the first answer fails', async () => {
    listMyTripEntries.mockRejectedValueOnce(new TypeError('boom'));
    const service = create();
    await settle();

    expect(service.isKnown()).toBe(true);
    expect(service.next()).toBeNull();
  });

  it('asks nothing without a session, and forgets the trip when logging out', async () => {
    currentUser.set(null);
    const service = create();
    await settle();
    expect(listMyTripEntries).not.toHaveBeenCalled();
    expect(service.next()).toBeNull();

    listMyTripEntries.mockResolvedValueOnce(page(driven('soon', '2026-12-14T08:00:00Z')));
    currentUser.set({ id: 'me' });
    await settle();
    expect(service.next()?.link).toBe('/tabs/trips/published/soon');

    currentUser.set(null);
    await settle();
    expect(service.next()).toBeNull();

    // Otra cuenta en el mismo dispositivo no ve el de la anterior
    listMyTripEntries.mockReturnValueOnce(new Promise(() => undefined));
    currentUser.set({ id: 'other' });
    TestBed.tick();
    expect(service.next()).toBeNull();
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
