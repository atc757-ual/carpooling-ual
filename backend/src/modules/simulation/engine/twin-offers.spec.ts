import type { Driver } from './population';
import {
  minuteOfDay,
  replaceDrivers,
  toPlanePoint,
  twinDrivers,
  twinOffersModeOf,
  twinTripsOf,
} from './twin-offers';
import {
  CAMPUS_PARKING,
  copiedTrip,
  ROQUETAS,
  snapshotWith,
} from './twin-offers.testing';

function driver(id: string, arrivalMin: number): Driver {
  return {
    id,
    origin: { x: 5, y: 5 },
    desiredArrivalMin: arrivalMin,
    desiredDepartureMin: arrivalMin + 360,
    windowMin: 15,
    seats: 3,
  };
}

describe('twin offers', () => {
  it('replaces the generator drivers unless the scenario says otherwise', () => {
    expect(twinOffersModeOf({})).toBe('replace');
    expect(twinOffersModeOf({ twinOffers: 'add' })).toBe('add');
    expect(twinOffersModeOf({ twinOffers: 'off' })).toBe('off');
    expect(twinOffersModeOf({ twinOffers: 'everything' })).toBe('replace');
  });

  it('places points in km from the campus', () => {
    expect(toPlanePoint([-2.4052, 36.83])).toEqual({ x: 0, y: 0 });
    const roquetas = toPlanePoint(ROQUETAS.coordinates);
    expect(Math.hypot(roquetas.x, roquetas.y)).toBeGreaterThan(15);
    expect(Math.hypot(roquetas.x, roquetas.y)).toBeLessThan(25);
  });

  it('reads the time of day in Madrid', () => {
    // En diciembre, Madrid va una hora por delante de UTC
    expect(minuteOfDay('2026-12-05T07:30:00.000Z')).toBe(8 * 60 + 30);
    expect(minuteOfDay('2026-07-01T07:30:00.000Z')).toBe(9 * 60 + 30);
  });

  it('offers the open trips of the next 24 h, with their free seats', () => {
    const trips = twinTripsOf(
      snapshotWith([
        copiedTrip({ id: 'viaje-1', availableSeats: 2 }),
        copiedTrip({ id: 'viaje-2', status: 'confirmed' }),
        copiedTrip({ id: 'viaje-3', status: 'in_progress' }),
        copiedTrip({ id: 'viaje-4', availableSeats: 0 }),
        copiedTrip({ id: 'viaje-5', departureAt: '2026-12-04T17:00:00.000Z' }),
        copiedTrip({ id: 'viaje-6', departureAt: '2026-12-06T07:30:00.000Z' }),
      ]),
    );

    expect(trips.map((trip) => trip.tripId)).toEqual(['viaje-1', 'viaje-2']);
    expect(trips[0]).toMatchObject({
      leg: 'to-campus',
      departureMin: 510,
      freeSeats: 2,
    });
  });

  it('takes the leg from the end on campus and the home end as the origin', () => {
    const [back] = twinTripsOf(
      snapshotWith([
        copiedTrip({
          id: 'viaje-1',
          route: {
            origin: CAMPUS_PARKING,
            destination: ROQUETAS,
            stops: [],
            track: [],
            trackPoints: 0,
            travelledKm: 0,
          },
        }),
      ]),
    );

    expect(back.leg).toBe('from-campus');
    expect(back.origin).toEqual(toPlanePoint(ROQUETAS.coordinates));
  });

  it('skips trips that do not touch the campus and works without a copy', () => {
    const elsewhere = copiedTrip({
      id: 'viaje-1',
      route: {
        origin: ROQUETAS,
        destination: ROQUETAS,
        stops: [],
        track: [],
        trackPoints: 0,
        travelledKm: 0,
      },
    });

    expect(twinTripsOf(snapshotWith([elsewhere]))).toEqual([]);
    expect(twinTripsOf(null)).toEqual([]);
  });

  it('puts each real trip in place of the driver closest in time, once', () => {
    const trips = twinTripsOf(
      snapshotWith([
        copiedTrip({ id: 'viaje-1', availableSeats: 1 }),
        copiedTrip({ id: 'viaje-2', availableSeats: 2 }),
      ]),
    );
    const drivers = [
      driver('d-1', 480),
      driver('d-2', 560),
      driver('d-3', 600),
    ];

    const result = replaceDrivers(drivers, { trips, leg: 'to-campus' });

    // Salen a las 8:30 desde Roquetas y llegan hacia las 9:10: se compara
    // llegada con llegada, así que sustituyen a d-2 (9:20) y a d-3 (10:00)
    expect(trips[0].legMin).toBeGreaterThan(530);
    expect(trips[0].legMin).toBeLessThan(560);
    expect(result.map(({ id }) => id)).toEqual(['d-1', 'd-2', 'd-3']);
    expect(result[0]).toBe(drivers[0]);
    expect(result[1]).toMatchObject({
      seats: 1,
      origin: trips[0].origin,
      desiredArrivalMin: trips[0].legMin,
      desiredDepartureMin: drivers[1].desiredDepartureMin,
    });
    expect(result[2]).toMatchObject({ seats: 2, origin: trips[1].origin });
    // Marcados con su viaje real, para contar a quién llevan
    expect(result[1].twinTripId).toBe(trips[0].tripId);
    expect(result[0].twinTripId).toBeUndefined();
  });

  it('leaves the other leg and runs out of drivers without failing', () => {
    const trips = twinTripsOf(
      snapshotWith([
        copiedTrip({ id: 'viaje-1' }),
        copiedTrip({ id: 'viaje-2' }),
      ]),
    );
    const drivers = [driver('d-1', 480)];

    expect(replaceDrivers(drivers, { trips, leg: 'from-campus' })).toEqual(
      drivers,
    );
    expect(replaceDrivers(drivers, { trips, leg: 'to-campus' })).toHaveLength(
      1,
    );
  });

  it('adds one driver per real trip with the id of the copied trip', () => {
    const trips = twinTripsOf(snapshotWith([copiedTrip({ id: 'viaje-1' })]));

    const [added] = twinDrivers(trips, { leg: 'to-campus', windowMin: 20 });

    expect(added).toMatchObject({
      id: 'viaje-1',
      windowMin: 20,
      seats: 3,
      twinTripId: 'viaje-1',
    });
    expect(twinDrivers(trips, { leg: 'from-campus', windowMin: 20 })).toEqual(
      [],
    );
  });
});
