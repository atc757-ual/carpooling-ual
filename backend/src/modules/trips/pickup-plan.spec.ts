import type { LineString, Point } from 'typeorm';
import {
  bestPickupOrder,
  fitsBudget,
  orderPickups,
  pickupOffsets,
  stopCount,
  stopPickupOffsets,
  usedDetourMin,
} from './pickup-plan';

function point(lon: number, lat: number): Point {
  return { type: 'Point', coordinates: [lon, lat] };
}

// Del centro de Almería al campus, en línea recta hacia el este
const ORIGIN = point(-2.4637, 36.8381);
const ROUTE: LineString = {
  type: 'LineString',
  coordinates: [
    [-2.4637, 36.8381],
    [-2.435, 36.834],
    [-2.4058, 36.8297],
  ],
};

describe('pickup plan', () => {
  it('orders the pickups along the route, whatever the order they came in', () => {
    const near = { id: 'near', location: point(-2.455, 36.837) };
    const middle = { id: 'middle', location: point(-2.435, 36.8345) };
    const far = { id: 'far', location: point(-2.41, 36.8302) };

    const ordered = orderPickups(ROUTE, [far, near, middle]);

    expect(ordered.map(({ id }) => id)).toEqual(['near', 'middle', 'far']);
  });

  it('counts the time spent on detours and stops against the direct route', () => {
    expect(
      usedDetourMin({ durationMin: 21, directDurationMin: 11, stops: 2 }),
    ).toBe(14);
  });

  it('never gives a negative detour (a shorter road route than the direct estimate)', () => {
    expect(
      usedDetourMin({ durationMin: 10, directDurationMin: 11, stops: 0 }),
    ).toBe(0);
  });

  it('does not count a pickup at the driver departure point as a stop', () => {
    const atOrigin = { id: 'a', location: point(-2.46371, 36.83811) };
    const onTheWay = { id: 'b', location: point(-2.435, 36.834) };

    expect(stopCount(ORIGIN, [atOrigin, onTheWay])).toBe(1);
    expect(stopCount(ORIGIN, [atOrigin])).toBe(0);
  });

  it('adds the stop time of every earlier pickup to the next pickup time', () => {
    expect(pickupOffsets([3, 4])).toEqual([3, 9]);
    expect(pickupOffsets([3, 4, 5])).toEqual([3, 9, 16]);
  });

  it('adds no stop time after a pickup at the departure point', () => {
    expect(pickupOffsets([0, 4])).toEqual([0, 4]);
  });

  it('fits the budget up to its last minute', () => {
    expect(fitsBudget(10, 10)).toBe(true);
    expect(fitsBudget(10.5, 10)).toBe(false);
  });
});

describe('stopPickupOffsets', () => {
  const stops = [
    { id: 'a', etaOffsetMin: 4 },
    { id: 'b', etaOffsetMin: 9 },
    { id: 'c', etaOffsetMin: 15 },
  ];

  it('adds the stop time of the earlier stops where someone boards', () => {
    const offsets = stopPickupOffsets(stops, new Set(['a', 'c']));

    expect(offsets).toEqual(
      new Map([
        ['a', 4],
        ['b', 4 + 9 - 4 + 2],
        ['c', 15 + 2],
      ]),
    );
  });

  it('keeps the route time while nobody boards before', () => {
    expect(stopPickupOffsets(stops, new Set())).toEqual(
      new Map([
        ['a', 4],
        ['b', 9],
        ['c', 15],
      ]),
    );
  });
});

describe('bestPickupOrder', () => {
  // Una matriz en línea: el punto i está en el km i (minutos = distancia)
  function lineMatrix(positions: number[]): number[][] {
    return positions.map((from) => positions.map((to) => Math.abs(to - from)));
  }

  it('finds the order with fewer minutes and what it saves', () => {
    // Salida en 0, recogidas en 8, 2 y 5 (el orden de hoy), campus en 10
    const { order, savedMin } = bestPickupOrder(lineMatrix([0, 8, 2, 5, 10]));

    expect(order).toEqual([1, 2, 0]);
    // Hoy: 8 + 6 + 3 + 5 = 22; bien ordenadas: 10
    expect(savedMin).toBe(12);
  });

  it('keeps the current order when it is already the fastest', () => {
    expect(bestPickupOrder(lineMatrix([0, 2, 5, 8, 10]))).toEqual({
      order: [0, 1, 2],
      savedMin: 0,
    });
  });

  it('leaves one pickup, or more than it can try, as they are', () => {
    expect(bestPickupOrder(lineMatrix([0, 4, 10])).order).toEqual([0]);
    const many = [0, 7, 6, 5, 4, 3, 2, 1, 10];
    expect(bestPickupOrder(lineMatrix(many))).toEqual({
      order: [0, 1, 2, 3, 4, 5, 6],
      savedMin: 0,
    });
  });
});
