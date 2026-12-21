import {
  applyDelays,
  type DelayHooks,
  type DelaySettings,
  LEAVE_RATE,
  MAX_DELAY_MIN,
  MEAN_DELAY_MIN,
  sampleDelayMin,
} from './delays';
import { createRandom, type Driver } from './population';
import type { RideOffer } from './ride-matcher';

// Números del azar en orden; se repite el último
function sequence(...values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

// El número que da un retraso exponencial de estos minutos (media sin lluvia)
const drawFor = (minutes: number): number =>
  1 - Math.exp(-minutes / MEAN_DELAY_MIN);
const LATE = 0.9; // por encima de la parte que sale a su hora

function offerWith(id: string, passengerIds: string[]): RideOffer {
  const driver: Driver = {
    id,
    origin: { x: 10, y: 0 },
    desiredArrivalMin: 540,
    desiredDepartureMin: 840,
    windowMin: 15,
    seats: 3,
  };
  return {
    driver,
    leg: 'to-campus',
    pickupMode: 'on_route',
    maxDetourM: 2000,
    stops: [],
    free: driver.seats - passengerIds.length,
    isCancelled: false,
    passengerIds,
    pickups: [],
  };
}

function settingsWith(thresholdMin: number, leaveRate: number): DelaySettings {
  return {
    thresholdMin,
    isRainy: false,
    leaveRate: { ...LEAVE_RATE, value: leaveRate },
  };
}

// Un viaje alternativo que llega a su hora más los minutos dados
function laterOffer(minutes: number): RideOffer {
  const offer = offerWith('d-alt', []);
  offer.driver = {
    ...offer.driver,
    desiredArrivalMin: offer.driver.desiredArrivalMin + minutes,
  };
  return offer;
}

function hooksThat(
  alternative: RideOffer | null,
): DelayHooks & { left: string[]; order: string[] } {
  const left: string[] = [];
  const order: string[] = [];
  return {
    left,
    order,
    leave: (_offer, passengerId) => {
      order.push(`leave ${passengerId}`);
      left.push(passengerId);
    },
    rebook: (passengerId) => {
      order.push(`rebook ${passengerId}`);
      return alternative;
    },
  };
}

describe('sampleDelayMin', () => {
  it('is on time most of the time and never above the cap', () => {
    expect(sampleDelayMin(() => 0.1, false)).toBe(0);
    expect(sampleDelayMin(sequence(LATE, 0.999999999), false)).toBe(
      MAX_DELAY_MIN,
    );
  });

  it('delays more when it rains', () => {
    const meanOf = (isRainy: boolean): number => {
      const random = createRandom(5);
      let total = 0;
      for (let i = 0; i < 2000; i++) total += sampleDelayMin(random, isRainy);
      return total / 2000;
    };

    expect(meanOf(true)).toBeGreaterThan(meanOf(false));
  });
});

describe('applyDelays', () => {
  it('alerts only above the real threshold', () => {
    const offers = [offerWith('d-1', ['p-1']), offerWith('d-2', ['p-2'])];

    const outcome = applyDelays(offers, {
      settings: settingsWith(5, 0),
      random: sequence(LATE, drawFor(3), LATE, drawFor(6.2), 0.5),
      hooks: hooksThat(laterOffer(0)),
    });

    expect(outcome.tally).toEqual({ alerts: 1, searched: 0, relocated: 0 });
    expect(outcome.delayByDriverId).toEqual(
      new Map([
        ['d-1', 3],
        ['d-2', 6],
      ]),
    );
  });

  it('searches without giving up the seat and leaves only with another trip', () => {
    const found = hooksThat(laterOffer(0));
    const relocated = applyDelays([offerWith('d-1', ['p-1'])], {
      settings: settingsWith(5, 1),
      random: sequence(LATE, drawFor(10), 0),
      hooks: found,
    });
    const notFound = hooksThat(null);
    const stayed = applyDelays([offerWith('d-1', ['p-1', 'p-2'])], {
      settings: settingsWith(5, 1),
      random: sequence(LATE, drawFor(10), 0),
      hooks: notFound,
    });

    expect(relocated.tally).toEqual({ alerts: 1, searched: 1, relocated: 1 });
    expect(found.order).toEqual(['rebook p-1', 'leave p-1']);
    expect(stayed.tally).toEqual({ alerts: 2, searched: 2, relocated: 0 });
    expect(notFound.left).toEqual([]);
    expect(stayed.exposure).toEqual({
      affected: 2,
      waitMin: 20,
      arrivalDelayMin: 20,
    });
  });

  it('counts the wait and the late arrival of those who stay and of those who move', () => {
    // p-1 no busca (espera y llega con todo el retraso) y p-2 encuentra otro
    // viaje que llega 4 min más tarde que el suyo
    const outcome = applyDelays([offerWith('d-1', ['p-1', 'p-2'])], {
      settings: settingsWith(5, 0.5),
      random: sequence(LATE, drawFor(10), 0.9, 0),
      hooks: hooksThat(laterOffer(4)),
    });

    expect(outcome.exposure).toEqual({
      affected: 2,
      waitMin: 10,
      arrivalDelayMin: 14,
    });
    expect(outcome.tally).toEqual({ alerts: 2, searched: 1, relocated: 1 });
  });

  it('does not count an earlier alternative as arriving early', () => {
    const outcome = applyDelays([offerWith('d-1', ['p-1'])], {
      settings: settingsWith(5, 1),
      random: sequence(LATE, drawFor(10), 0),
      hooks: hooksThat(laterOffer(-3)),
    });

    expect(outcome.exposure.arrivalDelayMin).toBe(0);
  });

  it('without the twin, the same rule after waiting up to the threshold', () => {
    const lostMinutes: number[] = [];
    const outcome = applyDelays([offerWith('d-1', ['p-1', 'p-2'])], {
      settings: { ...settingsWith(5, 0.5), hasTwin: false },
      random: sequence(LATE, drawFor(10), 0.9, 0),
      hooks: {
        leave: () => undefined,
        rebook: (_passengerId, _from, lostMin) => {
          lostMinutes.push(lostMin);
          return laterOffer(0);
        },
      },
    });

    expect(outcome.tally).toEqual({ alerts: 0, searched: 1, relocated: 1 });
    expect(outcome.exposure).toEqual({
      affected: 2,
      waitMin: 15,
      arrivalDelayMin: 10,
    });
    expect(lostMinutes).toEqual([5]);
  });

  it('with the twin, searches as soon as it is alerted', () => {
    const lostMinutes: number[] = [];
    applyDelays([offerWith('d-1', ['p-1'])], {
      settings: settingsWith(5, 1),
      random: sequence(LATE, drawFor(10), 0),
      hooks: {
        leave: () => undefined,
        rebook: (_passengerId, _from, lostMin) => {
          lostMinutes.push(lostMin);
          return null;
        },
      },
    });

    expect(lostMinutes).toEqual([0]);
  });

  it('skips cancelled trips and trips without passengers', () => {
    const cancelled = { ...offerWith('d-1', ['p-1']), isCancelled: true };

    const outcome = applyDelays([cancelled, offerWith('d-2', [])], {
      settings: settingsWith(0, 1),
      random: sequence(LATE),
      hooks: hooksThat(laterOffer(0)),
    });

    expect(outcome.delayByDriverId.size).toBe(0);
    expect(outcome.tally.alerts).toBe(0);
  });
});
