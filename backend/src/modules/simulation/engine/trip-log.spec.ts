import type { Driver } from './population';
import type { Leg, RideOffer } from './ride-matcher';
import { tripRecordsOf } from './trip-log';

function offerOf(
  id: string,
  {
    leg = 'to-campus',
    passengerIds = [],
    seats = 2,
    originTown,
  }: {
    leg?: Leg;
    passengerIds?: string[];
    seats?: number;
    originTown?: string;
  } = {},
): RideOffer {
  const driver: Driver = {
    id,
    // 10 km en línea recta (13,8 por carretera a 40 km/h: 20,7 min)
    origin: { x: 10, y: 0 },
    desiredArrivalMin: 540,
    desiredDepartureMin: 840,
    windowMin: 15,
    seats,
    originTown,
  };
  return {
    driver,
    leg,
    pickupMode: 'on_route',
    maxDetourM: 2000,
    stops: [],
    free: seats - passengerIds.length,
    isCancelled: false,
    passengerIds,
    pickups: [],
  };
}

const NONE = { copiedIds: new Set<string>(), delayByDriverId: new Map() };

describe('tripRecordsOf', () => {
  it('records the planned times, the seats and the delay of each trip', () => {
    const [record] = tripRecordsOf(
      [offerOf('d-1', { passengerIds: ['p-1'], originTown: 'Níjar' })],
      { ...NONE, delayByDriverId: new Map([['d-1', 7]]) },
    );

    expect(record).toEqual({
      driverAgentId: 'd-1',
      passengerAgentIds: ['p-1'],
      originTown: 'Níjar',
      leg: 'to-campus',
      plannedDepartureMin: 519,
      plannedArrivalMin: 540,
      delayMin: 7,
      detourMin: 0,
      offeredSeats: 2,
      occupiedSeats: 1,
      outcome: 'partial',
    });
  });

  it('counts the way back from the departure at the campus', () => {
    const [record] = tripRecordsOf(
      [offerOf('d-1', { leg: 'from-campus' })],
      NONE,
    );

    expect(record).toMatchObject({
      plannedDepartureMin: 840,
      plannedArrivalMin: 861,
      originTown: 'unknown',
      delayMin: 0,
    });
  });

  it('tells full, empty and cancelled trips apart', () => {
    const cancelled = { ...offerOf('d-3'), isCancelled: true };

    const outcomes = tripRecordsOf(
      [
        offerOf('d-1', { passengerIds: ['p-1', 'p-2'] }),
        offerOf('d-2'),
        cancelled,
      ],
      NONE,
    ).map((record) => record.outcome);

    expect(outcomes).toEqual(['full', 'empty', 'cancelled']);
  });

  it('leaves out the trips of the live twin copy', () => {
    const records = tripRecordsOf([offerOf('real-1'), offerOf('d-1')], {
      ...NONE,
      copiedIds: new Set(['real-1']),
    });

    expect(records.map((record) => record.driverAgentId)).toEqual(['d-1']);
  });
});
