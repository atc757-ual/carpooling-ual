import {
  ARRIVAL_COUNTS,
  ARRIVAL_FROM_MIN,
  DEPARTURE_COUNTS,
  DEPARTURE_FROM_MIN,
  MIN_STAY_MIN,
  sampleArrivalIn,
  sampleDepartureIn,
  SLOT_MINUTES,
} from './campus-schedule';
import {
  MOBILITY_SCHEDULES,
  pickSchedule,
  sampleDay,
  schedulesOf,
} from './mobility-schedules';
import { createRandom, Random } from './population';

// Distancia de variación total entre lo generado y la curva del wifi: la
// parte de las personas que cae en una franja distinta (0 = igual, 1 = nada)
function distanceToCurve(
  minutes: readonly number[],
  { counts, startMin }: { counts: readonly number[]; startMin: number },
): number {
  const histogram = new Array<number>(counts.length).fill(0);
  for (const minute of minutes) {
    const slot = Math.floor((minute - startMin) / SLOT_MINUTES);
    histogram[Math.min(counts.length - 1, Math.max(0, slot))] += 1;
  }
  const total = counts.reduce((sum, count) => sum + count, 0);
  const gaps = histogram.map((value, index) =>
    Math.abs(value / minutes.length - counts[index] / total),
  );
  return gaps.reduce((sum, gap) => sum + gap, 0) / 2;
}

// Cuenta los números que consume una función (semillas emparejadas)
function counting(random: Random): { random: Random; used: () => number } {
  let used = 0;
  return {
    random: () => {
      used += 1;
      return random();
    },
    used: () => used,
  };
}

describe('mobility schedules', () => {
  it('has five schedules with arrival before departure', () => {
    expect(MOBILITY_SCHEDULES.map(({ code }) => code)).toEqual([
      'grado',
      'grado-alarga',
      'grado-tarde',
      'personal',
      'master-doctorado',
    ]);
    for (const { arrival, departure } of MOBILITY_SCHEDULES) {
      expect(arrival[0]).toBeLessThan(arrival[1]);
      expect(departure[0]).toBeLessThan(departure[1]);
    }
  });

  it('takes the weights of the scenario and keeps the rest', () => {
    const schedules = schedulesOf({
      mobilitySchedules: { grado: 0.5, personal: -1, master: 0.3 },
    });

    expect(schedules[0].weight).toBe(0.5);
    expect(schedules[3].weight).toBe(MOBILITY_SCHEDULES[3].weight);
    expect(schedulesOf({})).toEqual(MOBILITY_SCHEDULES);
    expect(schedulesOf({ mobilitySchedules: 'grado' })).toEqual(
      MOBILITY_SCHEDULES,
    );
  });

  it('picks each schedule by its weight, with one number each time', () => {
    const { random, used } = counting(createRandom(1));
    const picks = new Map<string, number>();
    for (let index = 0; index < 20_000; index += 1) {
      const { code } = pickSchedule(random, MOBILITY_SCHEDULES);
      picks.set(code, (picks.get(code) ?? 0) + 1);
    }

    expect(used()).toBe(20_000);
    for (const { code, weight } of MOBILITY_SCHEDULES) {
      expect((picks.get(code) ?? 0) / 20_000).toBeCloseTo(weight, 1);
    }
    const onlyMaster = schedulesOf({
      mobilitySchedules: {
        grado: 0,
        'grado-alarga': 0,
        'grado-tarde': 0,
        personal: 0,
      },
    });
    expect(pickSchedule(createRandom(2), onlyMaster).code).toBe(
      'master-doctorado',
    );
  });

  it('keeps each day inside its windows and an hour on campus', () => {
    const random = createRandom(3);
    for (const schedule of MOBILITY_SCHEDULES) {
      for (let index = 0; index < 500; index += 1) {
        const { arrivalMin, departureMin } = sampleDay(random, schedule);
        expect(arrivalMin).toBeGreaterThanOrEqual(schedule.arrival[0]);
        expect(arrivalMin).toBeLessThan(schedule.arrival[1]);
        expect(departureMin).toBeGreaterThanOrEqual(schedule.departure[0]);
        expect(departureMin).toBeLessThan(schedule.departure[1]);
        expect(departureMin - arrivalMin).toBeGreaterThanOrEqual(MIN_STAY_MIN);
      }
    }
  });

  it('stays close to the wifi curves of the UAL', () => {
    const random = createRandom(7);
    const arrivals: number[] = [];
    const departures: number[] = [];
    for (let index = 0; index < 30_000; index += 1) {
      const day = sampleDay(random, pickSchedule(random, MOBILITY_SCHEDULES));
      arrivals.push(day.arrivalMin);
      departures.push(day.departureMin);
    }

    expect(
      distanceToCurve(arrivals, {
        counts: ARRIVAL_COUNTS,
        startMin: ARRIVAL_FROM_MIN,
      }),
    ).toBeLessThan(0.15);
    expect(
      distanceToCurve(departures, {
        counts: DEPARTURE_COUNTS,
        startMin: DEPARTURE_FROM_MIN,
      }),
    ).toBeLessThan(0.22);
  });
});

describe('windowed wifi curves', () => {
  it('draws arrivals inside the window with two numbers', () => {
    const { random, used } = counting(createRandom(4));
    const minute = sampleArrivalIn(random, [9 * 60 + 15, 9 * 60 + 40]);

    expect(minute).toBeGreaterThanOrEqual(9 * 60 + 15);
    expect(minute).toBeLessThan(9 * 60 + 40);
    expect(used()).toBe(2);
  });

  it('leaves after the minimum stay even when the window has passed', () => {
    const { random, used } = counting(createRandom(5));
    const late = sampleDepartureIn(random, {
      arrivalMin: 20 * 60,
      window: [12 * 60, 15 * 60],
    });

    expect(late).toBeGreaterThanOrEqual(20 * 60 + MIN_STAY_MIN);
    expect(used()).toBe(2);
  });
});
