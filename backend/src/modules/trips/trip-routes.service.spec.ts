import type { Point, Repository } from 'typeorm';
import type { TripRoute } from './entities/trip-route.entity';
import { TripStop } from './entities/trip-stop.entity';
import { OsrmUnavailableError, type OsrmClient } from './osrm.client';
import { estimateRoute } from './route-plan';
import { TripRoutesService } from './trip-routes.service';

const ORIGIN: Point = { type: 'Point', coordinates: [-2.61, 36.75] };
const STOP: Point = { type: 'Point', coordinates: [-2.6, 36.76] };
const CAMPUS: Point = { type: 'Point', coordinates: [-2.4045, 36.8322] };

describe('TripRoutesService.planDurationVia', () => {
  const route = jest.fn();
  const service = new TripRoutesService(
    {} as Repository<TripRoute>,
    { route } as unknown as OsrmClient,
  );

  beforeEach(() => jest.clearAllMocks());

  it('asks OSRM for the route through the stop', async () => {
    route.mockResolvedValue({ durationMin: 31 });

    expect(await service.planDurationVia(ORIGIN, STOP, CAMPUS)).toBe(31);
    expect(route).toHaveBeenCalledWith(ORIGIN, CAMPUS, [STOP]);
  });

  it('adds both estimated legs when OSRM is down', async () => {
    route.mockRejectedValue(new OsrmUnavailableError('timeout'));

    expect(await service.planDurationVia(ORIGIN, STOP, CAMPUS)).toBe(
      estimateRoute(ORIGIN, STOP).durationMin +
        estimateRoute(STOP, CAMPUS).durationMin,
    );
  });
});

describe('TripRoutesService.planVia', () => {
  const routeWithLegs = jest.fn();
  const service = new TripRoutesService(
    {} as Repository<TripRoute>,
    { routeWithLegs } as unknown as OsrmClient,
  );

  it('estimates every leg when OSRM is down, so accepting never fails', async () => {
    routeWithLegs.mockRejectedValue(new OsrmUnavailableError('timeout'));

    const { route, legsMin } = await service.planVia(ORIGIN, [STOP], CAMPUS);

    expect(legsMin).toEqual([
      estimateRoute(ORIGIN, STOP).durationMin,
      estimateRoute(STOP, CAMPUS).durationMin,
    ]);
    expect(route.source).toBe('estimated');
    expect(route.durationMin).toBe(legsMin[0] + legsMin[1]);
  });
});

describe('TripRoutesService.fastestPickupOrder', () => {
  const durationMatrixMin = jest.fn();
  const service = new TripRoutesService(
    {} as Repository<TripRoute>,
    { durationMatrixMin } as unknown as OsrmClient,
  );
  const NEAR = { id: 'near', location: STOP };
  const FAR = {
    id: 'far',
    location: { type: 'Point', coordinates: [-2.5, 36.8] } as Point,
  };

  beforeEach(() => jest.clearAllMocks());

  it('asks OSRM once and picks up in the order with fewer minutes', async () => {
    // [salida, near, far, campus]: ir primero a far y volver a near ahorra
    durationMatrixMin.mockResolvedValue([
      [0, 10, 4, 20],
      [10, 0, 5, 9],
      [4, 5, 0, 18],
      [20, 9, 18, 0],
    ]);

    const ordered = await service.fastestPickupOrder(
      ORIGIN,
      [NEAR, FAR],
      CAMPUS,
    );

    expect(durationMatrixMin).toHaveBeenCalledWith([
      ORIGIN,
      STOP,
      FAR.location,
      CAMPUS,
    ]);
    expect(ordered).toEqual([FAR, NEAR]);
  });

  it('keeps the order along the route when OSRM is down or there is one pickup', async () => {
    durationMatrixMin.mockRejectedValue(new OsrmUnavailableError('timeout'));

    expect(
      await service.fastestPickupOrder(ORIGIN, [NEAR, FAR], CAMPUS),
    ).toEqual([NEAR, FAR]);
    expect(await service.fastestPickupOrder(ORIGIN, [NEAR], CAMPUS)).toEqual([
      NEAR,
    ]);
    expect(durationMatrixMin).toHaveBeenCalledTimes(1);
  });

  // Un cliente sin la matriz (p. ej. el OSRM falso de los e2e) tampoco rompe
  // aceptar la plaza
  it('keeps the order along the route on any other failure', async () => {
    durationMatrixMin.mockRejectedValue(new TypeError('no table'));

    expect(
      await service.fastestPickupOrder(ORIGIN, [NEAR, FAR], CAMPUS),
    ).toEqual([NEAR, FAR]);
  });
});

describe('TripRoutesService.getForTrip', () => {
  const NOW = new Date('2026-11-08T10:00:00.000Z');
  const TRIP = { id: 't1', origin: ORIGIN, destination: CAMPUS };
  const OSRM_PLAN = {
    distanceKm: 18.4,
    durationMin: 21,
    geometry: {
      type: 'LineString' as const,
      coordinates: [ORIGIN.coordinates, STOP.coordinates, CAMPUS.coordinates],
    },
    source: 'osrm' as const,
  };
  // La ruta directa (sin paradas ni recogidas), la del CO₂ evitado
  const DIRECT_PLAN = { ...OSRM_PLAN, distanceKm: 7.5, durationMin: 14 };
  const route = jest.fn();
  const findOneBy = jest.fn();
  const findOneByOrFail = jest.fn();
  const upsert = jest.fn();
  const findPickups = jest.fn();
  const findStops = jest.fn();
  const routeWithLegs = jest.fn();
  const service = new TripRoutesService(
    {
      findOneBy,
      findOneByOrFail,
      upsert,
      manager: {
        find: (entity: unknown): Promise<unknown> =>
          (entity === TripStop
            ? findStops()
            : findPickups()) as Promise<unknown>,
      },
    } as unknown as Repository<TripRoute>,
    { route, routeWithLegs } as unknown as OsrmClient,
  );

  // Una ruta guardada hace unos minutos
  function savedRoute(source: 'osrm' | 'estimated', minutesAgo: number) {
    return {
      tripId: 't1',
      ...estimateRoute(ORIGIN, CAMPUS),
      source,
      updatedAt: new Date(NOW.getTime() - minutesAgo * 60_000),
    } as TripRoute;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    findOneByOrFail.mockResolvedValue({ tripId: 't1', ...OSRM_PLAN });
    findPickups.mockResolvedValue([]);
    findStops.mockResolvedValue([]);
  });

  it('goes through every stop of a trip that picks up at stops', async () => {
    const otherStop: Point = { type: 'Point', coordinates: [-2.5, 36.8] };
    findOneBy.mockResolvedValue({
      ...savedRoute('estimated', 5),
      directDurationMin: 14,
      directDistanceKm: 7.5,
    });
    findStops.mockResolvedValue([
      { location: STOP, position: 0 },
      { location: otherStop, position: 1 },
    ]);
    routeWithLegs.mockResolvedValue({ route: OSRM_PLAN, legsMin: [4, 6, 11] });
    route.mockResolvedValue(DIRECT_PLAN);

    await service.getForTrip(TRIP, NOW);

    expect(findPickups).not.toHaveBeenCalled();
    expect(routeWithLegs).toHaveBeenCalledWith(ORIGIN, CAMPUS, [
      STOP,
      otherStop,
    ]);
    expect(upsert).toHaveBeenCalledWith(
      {
        tripId: 't1',
        ...OSRM_PLAN,
        directDurationMin: 14,
        directDistanceKm: 7.5,
      },
      ['tripId'],
    );
  });

  it('asks OSRM again through the accepted pickups, and for the direct route apart', async () => {
    findOneBy.mockResolvedValue({
      ...savedRoute('estimated', 5),
      directDurationMin: 14,
      directDistanceKm: 7.5,
    });
    findPickups.mockResolvedValue([{ location: STOP, position: 0 }]);
    routeWithLegs.mockResolvedValue({ route: OSRM_PLAN, legsMin: [4, 17] });
    route.mockResolvedValue(DIRECT_PLAN);

    await service.getForTrip(TRIP, NOW);

    expect(routeWithLegs).toHaveBeenCalledWith(ORIGIN, CAMPUS, [STOP]);
    expect(upsert).toHaveBeenCalledWith(
      {
        tripId: 't1',
        ...OSRM_PLAN,
        directDurationMin: 14,
        directDistanceKm: 7.5,
      },
      ['tripId'],
    );
  });

  it('returns a road route as it is, without asking OSRM', async () => {
    const saved = savedRoute('osrm', 600);
    findOneBy.mockResolvedValue(saved);

    expect(await service.getForTrip(TRIP, NOW)).toBe(saved);
    expect(route).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('keeps a recent estimate without asking OSRM again', async () => {
    const saved = savedRoute('estimated', 4);
    findOneBy.mockResolvedValue(saved);

    expect(await service.getForTrip(TRIP, NOW)).toBe(saved);
    expect(route).not.toHaveBeenCalled();
  });

  it('replaces an old estimate with the road route', async () => {
    findOneBy.mockResolvedValue(savedRoute('estimated', 5));
    route.mockResolvedValue(OSRM_PLAN);

    const result = await service.getForTrip(TRIP, NOW);

    expect(route).toHaveBeenCalledWith(ORIGIN, CAMPUS);
    expect(upsert).toHaveBeenCalledWith(
      {
        tripId: 't1',
        ...OSRM_PLAN,
        directDurationMin: OSRM_PLAN.durationMin,
        directDistanceKm: OSRM_PLAN.distanceKm,
      },
      ['tripId'],
    );
    expect(result.source).toBe('osrm');
  });

  it('calculates a missing route, estimated if OSRM is down', async () => {
    findOneBy.mockResolvedValue(null);
    route.mockRejectedValue(new OsrmUnavailableError('timeout'));

    await service.getForTrip(TRIP, NOW);

    const estimate = estimateRoute(ORIGIN, CAMPUS);
    expect(upsert).toHaveBeenCalledWith(
      {
        tripId: 't1',
        ...estimate,
        directDurationMin: estimate.durationMin,
        directDistanceKm: estimate.distanceKm,
      },
      ['tripId'],
    );
  });

  // Sin ruta guardada y con paradas: la directa no es la que pasa por ellas
  // (exageraría la distancia del CO₂ evitado), sino la de OSRM sin ellas
  it('takes the direct route without the stops when a trip with stops has none saved', async () => {
    findOneBy.mockResolvedValue(null);
    findStops.mockResolvedValue([{ location: STOP, position: 0 }]);
    routeWithLegs.mockResolvedValue({ route: OSRM_PLAN, legsMin: [4, 17] });
    route.mockResolvedValue(DIRECT_PLAN);

    await service.getForTrip(TRIP, NOW);

    expect(route).toHaveBeenCalledWith(ORIGIN, CAMPUS);
    expect(upsert).toHaveBeenCalledWith(
      {
        tripId: 't1',
        ...OSRM_PLAN,
        directDurationMin: 14,
        directDistanceKm: 7.5,
      },
      ['tripId'],
    );
  });
});
