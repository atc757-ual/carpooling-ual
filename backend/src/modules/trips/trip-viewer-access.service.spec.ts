import { CAMPUS_PARKING_RADIUS_METERS } from '../places/campus-parkings.service';
import type { Point } from 'typeorm';
import type { CampusParkingsService } from '../places/campus-parkings.service';
import type { Trip } from './entities/trip.entity';
import type { TripRoute } from './entities/trip-route.entity';
import {
  type PassengerLeg,
  TripViewerAccessService,
} from './trip-viewer-access.service';
import type { TripRouteView, TripView } from './trips.service';

const point = (lon: number, lat: number): Point => ({
  type: 'Point',
  coordinates: [lon, lat],
});

const HOME = point(-2.40551, 36.83812);
const CAMPUS = point(-2.40422, 36.82898);

const TRIP = {
  id: 't1',
  driverId: 'driver',
  origin: HOME,
  originName: 'Calle Profesor Mulian, 29',
  originLocality: 'Almería',
  destination: CAMPUS,
  destinationName: 'Campus UAL · Parking P1 (Sur)',
} as Trip;

const VIEW = { trip: TRIP } as TripView;
const ROUTE_VIEW = {
  trip: TRIP,
  route: {
    geometry: {
      type: 'LineString',
      coordinates: [HOME.coordinates, [-2.41, 36.835], CAMPUS.coordinates],
    },
  } as TripRoute,
} as TripRouteView;

const PICKUP = point(-2.41, 36.835);
const RETURN_TRIP = {
  ...TRIP,
  origin: CAMPUS,
  originName: 'Campus UAL · Parking P1 (Sur)',
  destination: HOME,
  destinationName: 'Calle Profesor Mulian, 29',
  destinationLocality: 'Almería',
} as Trip;

describe('TripViewerAccessService', () => {
  const isNearAny = jest.fn((target: Point) =>
    Promise.resolve(target === CAMPUS),
  );
  let access: TripViewerAccessService;

  beforeEach(() => {
    isNearAny.mockClear();
    access = new TripViewerAccessService({
      isNearAny,
    } as unknown as CampusParkingsService);
  });

  it('shows the exact points to the driver', async () => {
    expect(await access.tripFor(VIEW, { id: 'driver' })).toBe(VIEW);
    expect(isNearAny).not.toHaveBeenCalled();
  });

  it('rounds the home of the driver for anyone else, but not the campus', async () => {
    const seen = await access.tripFor(VIEW, { id: 'other' });

    expect(seen.isLocationApproximate).toBe(true);
    expect(seen.trip.origin).toEqual(point(-2.405, 36.84));
    expect(seen.trip.destination).toBe(CAMPUS);
    // La población en vez de la calle; el parking, tal cual
    expect(seen.trip.originName).toBe('Almería');
    expect(seen.trip.destinationName).toBe('Campus UAL · Parking P1 (Sur)');
    expect(isNearAny).toHaveBeenCalledWith(HOME, CAMPUS_PARKING_RADIUS_METERS);
  });

  it('hides the route from anyone else', async () => {
    expect(await access.routeFor(ROUTE_VIEW, { id: 'driver' })).toBe(
      ROUTE_VIEW,
    );
    expect(await access.routeFor(ROUTE_VIEW, { id: 'other' })).toEqual({
      ...ROUTE_VIEW,
      isGeometryHidden: true,
    });
  });

  describe('a passenger with a seat', () => {
    const DROPOFF = point(-2.6, 36.75);
    const legs = new Map<string, PassengerLeg>([
      [
        'to-campus',
        { pickup: { point: PICKUP, name: 'Calle Real, 5' }, dropoff: null },
      ],
      [
        'from-campus',
        {
          pickup: { point: CAMPUS, name: 'Campus UAL · Parking P1 (Sur)' },
          dropoff: { point: DROPOFF, name: 'Avenida Carlos III, 12' },
        },
      ],
      ['older', { pickup: { point: CAMPUS, name: null }, dropoff: null }],
    ]);

    beforeEach(() => {
      access.onPassengerLeg((_tripId, userId) =>
        Promise.resolve(legs.get(userId) ?? null),
      );
    });

    it('sees their pickup instead of the home of the driver on the way to campus', async () => {
      const seen = await access.tripFor(VIEW, { id: 'to-campus' });

      expect(seen.isLocationApproximate).toBe(false);
      expect(seen.trip.origin).toBe(PICKUP);
      expect(seen.trip.originName).toBe('Calle Real, 5');
      expect(seen.trip.destination).toBe(CAMPUS);
    });

    it('sees where they get off on the way back', async () => {
      const seen = await access.tripFor({ trip: RETURN_TRIP } as TripView, {
        id: 'from-campus',
      });

      expect(seen.trip.origin).toBe(CAMPUS);
      expect(seen.trip.destination).toBe(DROPOFF);
      expect(seen.trip.destinationName).toBe('Avenida Carlos III, 12');
    });

    it('sees the area of the driver when the request has no dropoff', async () => {
      const seen = await access.tripFor({ trip: RETURN_TRIP } as TripView, {
        id: 'older',
      });

      expect(seen.isLocationApproximate).toBe(true);
      expect(seen.trip.destination).toEqual(point(-2.405, 36.84));
      expect(seen.trip.destinationName).toBe('Almería');
    });

    it('sees the route only from their pickup on', async () => {
      const seen = await access.routeFor(ROUTE_VIEW, { id: 'to-campus' });

      expect(seen.isGeometryHidden).toBeUndefined();
      expect(seen.route.geometry.coordinates).toEqual([
        PICKUP.coordinates,
        [-2.41, 36.835],
        CAMPUS.coordinates,
      ]);
    });

    // Los textos de otros módulos (correos, chat…) usan los mismos nombres
    it('names the trip for each one as the trip itself', async () => {
      expect(await access.namesFor(TRIP, 'driver')).toEqual({
        originName: 'Calle Profesor Mulian, 29',
        destinationName: 'Campus UAL · Parking P1 (Sur)',
      });
      expect(await access.namesFor(TRIP, 'to-campus')).toEqual({
        originName: 'Calle Real, 5',
        destinationName: 'Campus UAL · Parking P1 (Sur)',
      });
      expect(await access.namesFor(TRIP, 'other')).toEqual({
        originName: 'Almería',
        destinationName: 'Campus UAL · Parking P1 (Sur)',
      });
    });

    it('sees no route when it would end at the home of the driver', async () => {
      const seen = await access.routeFor(
        { ...ROUTE_VIEW, trip: RETURN_TRIP },
        { id: 'older' },
      );

      expect(seen.isGeometryHidden).toBe(true);
    });
  });
});
