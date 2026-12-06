import {
  ARRIVAL_COUNTS,
  ARRIVAL_FROM_MIN,
  ARRIVAL_TO_MIN,
  DEPARTURE_COUNTS,
  DEPARTURE_TO_MIN,
  MIN_STAY_MIN,
  sampleArrival,
  sampleDeparture,
} from './campus-schedule';
import { createRandom } from './population';

const SAMPLES = 20_000;

// Parte de las muestras entre dos horas (en minutos del día)
function shareBetween(
  values: number[],
  fromMin: number,
  toMin: number,
): number {
  return values.filter((v) => v >= fromMin && v < toMin).length / values.length;
}

function countsShare(
  counts: readonly number[],
  {
    startMin,
    fromMin,
    toMin,
  }: { startMin: number; fromMin: number; toMin: number },
): number {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const inRange = counts
    .filter((_, i) => startMin + i * 30 >= fromMin && startMin + i * 30 < toMin)
    .reduce((sum, count) => sum + count, 0);
  return inRange / total;
}

describe('campus schedule (wifi of the UAL)', () => {
  it('has one count per 30-minute slot of the day ranges', () => {
    expect(ARRIVAL_COUNTS).toHaveLength(28);
    expect(DEPARTURE_COUNTS).toHaveLength(28);
    expect(ARRIVAL_TO_MIN).toBe(21 * 60);
    expect(DEPARTURE_TO_MIN).toBe(22 * 60);
  });

  it('draws the arrivals with the shape of the wifi curve', () => {
    const random = createRandom(7);
    const arrivals = Array.from({ length: SAMPLES }, () =>
      sampleArrival(random),
    );

    expect(Math.min(...arrivals)).toBeGreaterThanOrEqual(ARRIVAL_FROM_MIN);
    expect(Math.max(...arrivals)).toBeLessThan(ARRIVAL_TO_MIN);
    // De 9:00 a 10:00, la hora con más llegadas
    const expected = countsShare(ARRIVAL_COUNTS, {
      startMin: ARRIVAL_FROM_MIN,
      fromMin: 9 * 60,
      toMin: 10 * 60,
    });
    expect(shareBetween(arrivals, 9 * 60, 10 * 60)).toBeCloseTo(expected, 1);
    // Y una ola de tarde (15:00-17:00)
    expect(shareBetween(arrivals, 15 * 60, 17 * 60)).toBeGreaterThan(0.1);
  });

  it('never leaves before the minimum stay, even when arriving late', () => {
    const random = createRandom(11);
    for (const arrival of [
      ARRIVAL_FROM_MIN,
      12 * 60 + 10,
      ARRIVAL_TO_MIN - 1,
    ]) {
      for (let i = 0; i < 500; i += 1) {
        const departure = sampleDeparture(random, arrival);
        expect(departure).toBeGreaterThanOrEqual(arrival + MIN_STAY_MIN);
        expect(departure).toBeLessThan(DEPARTURE_TO_MIN);
      }
    }
  });

  it('gives the same times with the same seed', () => {
    const first = createRandom(3);
    const second = createRandom(3);
    const times = (random: () => number) =>
      Array.from({ length: 50 }, () => {
        const arrival = sampleArrival(random);
        return [arrival, sampleDeparture(random, arrival)];
      });

    expect(times(first)).toEqual(times(second));
  });
});
