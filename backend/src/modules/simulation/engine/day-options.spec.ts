import type { ScenarioConfig } from '../scenario-config';
import { simulateDay } from './agent-replica';
import { type DayOptions, runDelays } from './day-options';
import { LEAVE_RATE } from './delays';
import { createDayRandom, createRandom } from './population';
import type { Commuter } from './population';
import type { RideMatch, RideOffer } from './ride-matcher';
import type { SimulatedTripRecord } from './trip-log';
import { emptyUnmatchedByReason } from './unmatched-reasons';

const S1: ScenarioConfig = {
  code: 'S1',
  name: 'S1',
  users: 600,
  adoptionRate: 0.5,
  modalSplit: { own_car: 0.3, public_transport: 0.5, other: 0.2 },
  timeWindowMin: 15,
  parameters: { staffUsers: 0 },
};

function delaysWith(thresholdMin: number, leaveRate: number) {
  return {
    settings: {
      thresholdMin,
      isRainy: false,
      leaveRate: { ...LEAVE_RATE, value: leaveRate },
    },
    random: createRandom(99),
  };
}

describe('runDelays', () => {
  const lateTrip = (): RideOffer => ({
    driver: {
      id: 'd-1',
      origin: { x: 10, y: 0 },
      desiredArrivalMin: 540,
      desiredDepartureMin: 840,
      windowMin: 15,
      seats: 2,
    },
    leg: 'to-campus',
    pickupMode: 'on_route',
    maxDetourM: 2000,
    stops: [],
    free: 1,
    isCancelled: false,
    passengerIds: ['p-1'],
    pickups: [],
  });
  const lateRandom = () => 0.95;

  it('strands who leaves when there is no other trip, and frees the seat', () => {
    const offer = lateTrip();
    const unboard = jest.fn();
    const passenger = {
      id: 'p-1',
      origin: { x: 5, y: 0 },
      desiredArrivalMin: 540,
      desiredDepartureMin: 840,
      windowMin: 15,
    };

    const delayed = runDelays(
      { delays: { ...delaysWith(0, 1), random: lateRandom } },
      {
        offers: [offer],
        passengers: [passenger],
        detourWeight: 1,
        board: jest.fn(),
        unboard,
      },
    );

    expect(delayed.stranded).toEqual([passenger]);
    expect(offer).toMatchObject({ passengerIds: [], free: 2 });
    expect(unboard).toHaveBeenCalledWith(offer, 'p-1');
  });

  it('moves who leaves to another trip with free seats', () => {
    const other = { ...lateTrip(), passengerIds: [], free: 2 };
    other.driver = { ...other.driver, id: 'd-2' };
    const board = jest.fn<void, [Commuter, RideMatch]>();

    const delayed = runDelays(
      { delays: { ...delaysWith(0, 1), random: lateRandom } },
      {
        offers: [lateTrip(), other],
        passengers: [
          {
            id: 'p-1',
            origin: { x: 5, y: 0 },
            desiredArrivalMin: 540,
            desiredDepartureMin: 840,
            windowMin: 15,
          },
        ],
        detourWeight: 1,
        board,
        unboard: jest.fn(),
      },
    );

    expect(delayed.tally).toMatchObject({ left: 1, relocated: 1 });
    expect(board.mock.calls[0][1].offer).toBe(other);
  });

  it('without the twin, searches with the margin lost waiting', () => {
    // Otro viaje que llega 12 min después: cabe en los 15 min de margen, no
    // en los 10 que quedan tras esperar los 5 del umbral
    const relocate = (hasTwin: boolean) => {
      const other = { ...lateTrip(), passengerIds: [], free: 2 };
      other.driver = { ...other.driver, id: 'd-2', desiredArrivalMin: 552 };
      const delayExposure = { affected: 0, waitMin: 0 };
      const { settings } = delaysWith(5, 1);
      const delayed = runDelays(
        {
          delays: {
            settings: { ...settings, hasTwin },
            random: lateRandom,
          },
          delayExposure,
        },
        {
          offers: [lateTrip(), other],
          passengers: [
            {
              id: 'p-1',
              origin: { x: 5, y: 0 },
              desiredArrivalMin: 540,
              desiredDepartureMin: 840,
              windowMin: 15,
            },
          ],
          detourWeight: 1,
          board: jest.fn(),
          unboard: jest.fn(),
        },
      );
      return { tally: delayed.tally, delayExposure };
    };

    const withTwin = relocate(true);
    const withoutTwin = relocate(false);

    expect(withTwin.tally).toMatchObject({ alerts: 1, relocated: 1 });
    expect(withTwin.delayExposure).toEqual({ affected: 1, waitMin: 0 });
    expect(withoutTwin.tally).toMatchObject({ alerts: 0, stranded: 1 });
    expect(withoutTwin.delayExposure).toEqual({ affected: 1, waitMin: 5 });
  });

  it('cannot move a passenger it does not know', () => {
    const delayed = runDelays(
      { delays: { ...delaysWith(0, 1), random: lateRandom } },
      {
        offers: [lateTrip()],
        passengers: [],
        detourWeight: 1,
        board: jest.fn(),
        unboard: jest.fn(),
      },
    );

    expect(delayed.tally).toMatchObject({ left: 1, stranded: 1 });
  });
});

describe('simulateDay with the daily options', () => {
  it('logs one record per trip with its passengers', () => {
    const tripLog: SimulatedTripRecord[] = [];

    const day = simulateDay(S1, createDayRandom(3), null, { tripLog });

    const { finished, expired, cancelled } = day.trips;
    expect(tripLog).toHaveLength(finished + expired + cancelled);
    expect(tripLog.reduce((n, t) => n + t.passengerAgentIds.length, 0)).toBe(
      day.coveredPassengers,
    );
    expect(day.delays).toBeUndefined();
  });

  it('gives a reason for every request without a seat', () => {
    const unmatchedByReason = emptyUnmatchedByReason();

    const day = simulateDay(S1, createDayRandom(3), null, {
      unmatchedByReason,
    });

    const total = Object.values(unmatchedByReason).reduce((a, b) => a + b, 0);
    expect(total).toBe(day.passengers - day.coveredPassengers);
  });

  it('does not alert below the real threshold', () => {
    const day = simulateDay(S1, createDayRandom(3), null, {
      delays: delaysWith(30, 1),
    });

    expect(day.delays).toEqual({
      alerts: 0,
      left: 0,
      relocated: 0,
      stranded: 0,
    });
  });

  it('moves those who leave a late trip, and uncovers the stranded', () => {
    const plain = simulateDay(S1, createDayRandom(3));
    const options: DayOptions = {
      tripLog: [],
      delays: delaysWith(0, 1),
    };

    const day = simulateDay(S1, createDayRandom(3), null, options);

    const tally = day.delays!;
    expect(tally.alerts).toBeGreaterThan(0);
    expect(tally.left).toBe(tally.alerts);
    expect(tally.relocated + tally.stranded).toBe(tally.left);
    expect(day.coveredPassengers).toBe(
      plain.coveredPassengers - tally.stranded,
    );
    expect(options.tripLog!.some((trip) => trip.delayMin > 0)).toBe(true);
  });
});
