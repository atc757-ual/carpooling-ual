import type { ScenarioConfig } from '../scenario-config';
import { simulateDay } from './agent-replica';
import {
  type DayOptions,
  emptyTimeOffsetTally,
  runDelays,
  tallyTimeOffset,
  type TimeOffsetTally,
} from './day-options';
import { LEAVE_RATE } from './delays';
import { createDayRandom, createRandom } from './population';
import type { RideOffer } from './ride-matcher';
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

  const passenger = {
    id: 'p-1',
    origin: { x: 5, y: 0 },
    desiredArrivalMin: 540,
    desiredDepartureMin: 840,
    windowMin: 15,
  };
  // Otro viaje con plazas que llega (y sale) estos minutos después
  const laterTrip = (minutes: number): RideOffer => {
    const other = { ...lateTrip(), passengerIds: [], free: 2 };
    other.driver = {
      ...other.driver,
      id: 'd-2',
      desiredArrivalMin: 540 + minutes,
    };
    return other;
  };

  it('keeps the seat when there is no other trip', () => {
    const offer = lateTrip();
    const unboard = jest.fn();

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

    expect(delayed.tally).toEqual({ alerts: 1, searched: 1, relocated: 0 });
    expect(offer).toMatchObject({ passengerIds: ['p-1'], free: 1 });
    expect(unboard).not.toHaveBeenCalled();
  });

  it('boards another trip first and then leaves the late one', () => {
    const offer = lateTrip();
    const other = laterTrip(12);
    const calls: string[] = [];

    const delayed = runDelays(
      { delays: { ...delaysWith(0, 1), random: lateRandom } },
      {
        offers: [offer, other],
        passengers: [passenger],
        detourWeight: 1,
        board: (_passenger, match) =>
          calls.push(`board ${match.offer.driver.id}`),
        unboard: (from) => calls.push(`unboard ${from.driver.id}`),
      },
    );

    expect(delayed.tally).toEqual({ alerts: 1, searched: 1, relocated: 1 });
    expect(calls).toEqual(['board d-2', 'unboard d-1']);
    expect(offer).toMatchObject({ passengerIds: [], free: 2 });
  });

  it('only offers trips leaving after the request cutoff', () => {
    // Sale 5 min después del suyo: dentro del corte de 10 min
    const delayed = runDelays(
      { delays: { ...delaysWith(0, 1), random: lateRandom } },
      {
        offers: [lateTrip(), laterTrip(5)],
        passengers: [passenger],
        detourWeight: 1,
        board: jest.fn(),
        unboard: jest.fn(),
      },
    );

    expect(delayed.tally).toMatchObject({ searched: 1, relocated: 0 });
  });

  it('without the twin, the trips that left while waiting are gone', () => {
    // Llega 12 min después: con el aviso, sale tras el corte (12 >= 0 + 10);
    // sin gemelo, el pasajero busca tras esperar los 5 min del umbral y ya
    // no llega a pedirla (12 < 5 + 10). El retraso del suyo es de 12 min
    const relocate = (hasTwin: boolean) => {
      const delayExposure = { affected: 0, waitMin: 0, arrivalDelayMin: 0 };
      const { settings } = delaysWith(5, 1);
      const delayed = runDelays(
        {
          delays: { settings: { ...settings, hasTwin }, random: lateRandom },
          delayExposure,
        },
        {
          offers: [lateTrip(), laterTrip(12)],
          passengers: [passenger],
          detourWeight: 1,
          board: jest.fn(),
          unboard: jest.fn(),
        },
      );
      return { tally: delayed.tally, delayExposure };
    };

    const withTwin = relocate(true);
    const withoutTwin = relocate(false);

    expect(withTwin.tally).toEqual({ alerts: 1, searched: 1, relocated: 1 });
    expect(withTwin.delayExposure).toEqual({
      affected: 1,
      waitMin: 0,
      arrivalDelayMin: 12,
    });
    expect(withoutTwin.tally).toEqual({
      alerts: 0,
      searched: 1,
      relocated: 0,
    });
    expect(withoutTwin.delayExposure).toEqual({
      affected: 1,
      waitMin: 12,
      arrivalDelayMin: 12,
    });
  });

  it('cannot move a passenger it does not know', () => {
    const delayed = runDelays(
      { delays: { ...delaysWith(0, 1), random: lateRandom } },
      {
        offers: [lateTrip(), laterTrip(12)],
        passengers: [],
        detourWeight: 1,
        board: jest.fn(),
        unboard: jest.fn(),
      },
    );

    expect(delayed.tally).toEqual({ alerts: 1, searched: 1, relocated: 0 });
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

    expect(day.delays).toEqual({ alerts: 0, searched: 0, relocated: 0 });
  });

  it('moves some of those who search, and nobody loses a seat', () => {
    const plain = simulateDay(S1, createDayRandom(3));
    const options: DayOptions = {
      tripLog: [],
      delays: delaysWith(0, 1),
    };

    const day = simulateDay(S1, createDayRandom(3), null, options);

    const tally = day.delays!;
    expect(tally.alerts).toBeGreaterThan(0);
    expect(tally.searched).toBe(tally.alerts);
    expect(tally.relocated).toBeLessThanOrEqual(tally.searched);
    expect(day.coveredPassengers).toBe(plain.coveredPassengers);
    expect(options.tripLog!.some((trip) => trip.delayMin > 0)).toBe(true);
  });
});

describe('tallyTimeOffset', () => {
  it('counts before, on time and after the desired time', () => {
    const tally = emptyTimeOffsetTally();

    for (const minutes of [-12, -1, 0, 3]) tallyTimeOffset(tally, minutes);

    expect(tally).toEqual({ before: 2, onTime: 1, after: 1 });
  });
});

describe('simulateDay counting the time offsets', () => {
  // Un día con bastantes emparejados en los dos tramos
  const BIG_S1: ScenarioConfig = { ...S1, users: 4000 };
  const S6: ScenarioConfig = {
    ...BIG_S1,
    code: 'S6',
    timeWindowMin: 30,
    parameters: { ...S1.parameters, oneSidedWindow: true },
  };
  const total = ({ before, onTime, after }: TimeOffsetTally) =>
    before + onTime + after;
  const emptyOffsets = () => ({
    'to-campus': emptyTimeOffsetTally(),
    'from-campus': emptyTimeOffsetTally(),
  });

  it('counts the matched passengers without changing the day', () => {
    const timeOffsets = emptyOffsets();

    const day = simulateDay(BIG_S1, createDayRandom(3), null, {
      timeOffsets,
    });

    // Todo igual salvo el tiempo de búsqueda, que es de reloj
    const withoutClock = (result: ReturnType<typeof simulateDay>) => ({
      ...result,
      matchingP95Ms: 0,
    });
    const counted = withoutClock(day);
    const plain = withoutClock(simulateDay(BIG_S1, createDayRandom(3)));
    expect(counted).toEqual(plain);
    expect(total(timeOffsets['to-campus'])).toBeGreaterThan(0);
    expect(total(timeOffsets['from-campus'])).toBeGreaterThan(0);
  });

  it('with the app window, nobody arrives late or leaves early', () => {
    const timeOffsets = emptyOffsets();

    simulateDay(S6, createDayRandom(3), null, { timeOffsets });

    expect(total(timeOffsets['to-campus'])).toBeGreaterThan(0);
    expect(timeOffsets['to-campus'].after).toBe(0);
    expect(total(timeOffsets['from-campus'])).toBeGreaterThan(0);
    expect(timeOffsets['from-campus'].before).toBe(0);
  });
});
