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

function hooksThat(canRebook: boolean): DelayHooks & { left: string[] } {
  const left: string[] = [];
  return {
    left,
    leave: (_offer, passengerId) => left.push(passengerId),
    rebook: () => canRebook,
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
      hooks: hooksThat(true),
    });

    expect(outcome.tally).toEqual({
      alerts: 1,
      left: 0,
      relocated: 0,
      stranded: 0,
    });
    expect(outcome.delayByDriverId).toEqual(
      new Map([
        ['d-1', 3],
        ['d-2', 6],
      ]),
    );
  });

  it('relocates or strands those who leave', () => {
    const late = sequence(LATE, drawFor(10), 0);
    const relocated = applyDelays([offerWith('d-1', ['p-1'])], {
      settings: settingsWith(5, 1),
      random: late,
      hooks: hooksThat(true),
    });
    const hooks = hooksThat(false);
    const stranded = applyDelays([offerWith('d-1', ['p-1', 'p-2'])], {
      settings: settingsWith(5, 1),
      random: sequence(LATE, drawFor(10), 0),
      hooks,
    });

    expect(relocated.tally).toMatchObject({ left: 1, relocated: 1 });
    expect(stranded.tally).toMatchObject({ alerts: 2, left: 2, stranded: 2 });
    expect(stranded.strandedIds).toEqual(['p-1', 'p-2']);
    expect(hooks.left).toEqual(['p-1', 'p-2']);
  });

  it('counts the wait of those who stay and of those who leave', () => {
    // p-1 se queda (espera todo el retraso) y p-2 lo deja con el aviso
    const outcome = applyDelays([offerWith('d-1', ['p-1', 'p-2'])], {
      settings: settingsWith(5, 0.5),
      random: sequence(LATE, drawFor(10), 0.9, 0),
      hooks: hooksThat(true),
    });

    expect(outcome.exposure).toEqual({ affected: 2, waitMin: 10 });
    expect(outcome.tally).toMatchObject({ alerts: 2, left: 1 });
  });

  it('without the twin, waits up to the threshold and searches with less margin', () => {
    const lostMinutes: number[] = [];
    const outcome = applyDelays([offerWith('d-1', ['p-1', 'p-2'])], {
      settings: { ...settingsWith(5, 0.5), hasTwin: false },
      random: sequence(LATE, drawFor(10), 0.9, 0),
      hooks: {
        leave: () => undefined,
        rebook: (_passengerId, _from, lostMin) => {
          lostMinutes.push(lostMin);
          return false;
        },
      },
    });

    expect(outcome.tally).toEqual({
      alerts: 0,
      left: 1,
      relocated: 0,
      stranded: 1,
    });
    expect(outcome.exposure).toEqual({ affected: 2, waitMin: 15 });
    expect(lostMinutes).toEqual([5]);
  });

  it('with the twin, searches with the whole margin', () => {
    const lostMinutes: number[] = [];
    applyDelays([offerWith('d-1', ['p-1'])], {
      settings: settingsWith(5, 1),
      random: sequence(LATE, drawFor(10), 0),
      hooks: {
        leave: () => undefined,
        rebook: (_passengerId, _from, lostMin) => {
          lostMinutes.push(lostMin);
          return true;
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
      hooks: hooksThat(true),
    });

    expect(outcome.delayByDriverId.size).toBe(0);
    expect(outcome.tally.alerts).toBe(0);
  });
});
