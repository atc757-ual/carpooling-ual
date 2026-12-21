import type { Commuter, Driver, Population } from './population';
import { returnPopulationOf, returnsByBus, strandedOf } from './return-leg';

function commuter(id: string, overrides: Partial<Commuter> = {}): Commuter {
  return {
    id,
    origin: { x: 1, y: 1 },
    desiredArrivalMin: 540,
    desiredDepartureMin: 840,
    windowMin: 15,
    originTown: 'Almería',
    ...overrides,
  };
}

function population(): Population {
  const driver: Driver = { ...commuter('d-1'), seats: 3 };
  return {
    drivers: [driver],
    passengers: [
      commuter('p-came'),
      commuter('p-drove'),
      commuter('p-bus', { isOtherMode: true }),
    ],
    soloCommuters: [commuter('s-1')],
  };
}

describe('returnPopulationOf', () => {
  it('lets a car user who got no outbound seat drive back instead of asking for a return seat', () => {
    const result = returnPopulationOf(population(), new Set(['p-drove']));

    expect(result.passengers.map(({ id }) => id)).toEqual(['p-came', 'p-bus']);
    expect(result.soloCommuters.map(({ id }) => id)).toEqual([
      's-1',
      'p-drove',
    ]);
  });

  it('keeps the other-mode passengers asking for the return seat even without an outbound one', () => {
    const result = returnPopulationOf(population(), new Set(['p-bus']));

    expect(result.passengers.map(({ id }) => id)).toContain('p-bus');
    expect(result.soloCommuters.map(({ id }) => id)).toEqual(['s-1']);
  });

  it('keeps the drivers in both legs', () => {
    const result = returnPopulationOf(population(), new Set(['p-drove']));

    expect(result.drivers.map(({ id }) => id)).toEqual(['d-1']);
  });

  it('changes nothing when everybody got an outbound seat', () => {
    const before = population();
    const result = returnPopulationOf(before, new Set());

    expect(result.passengers).toEqual(before.passengers);
    expect(result.soloCommuters).toEqual(before.soloCommuters);
  });
});

describe('returnsByBus', () => {
  it('sends home by bus a passenger from a town with a bus line', () => {
    expect(returnsByBus(commuter('p', { originTown: 'Almería' }))).toBe(true);
  });

  it('counts a car trip when the town has no known bus line', () => {
    expect(returnsByBus(commuter('p', { originTown: 'Tabernas' }))).toBe(false);
    expect(returnsByBus(commuter('p', { originTown: undefined }))).toBe(false);
  });

  it('leaves the other-mode passengers in their own mode', () => {
    expect(returnsByBus(commuter('p', { isOtherMode: true }))).toBe(false);
  });
});

describe('strandedOf', () => {
  it('counts only the passengers who came by car', () => {
    const stranded = strandedOf([
      commuter('p-1'),
      commuter('p-2', { isOtherMode: true }),
    ]);

    expect(stranded.map(({ id }) => id)).toEqual(['p-1']);
  });
});
