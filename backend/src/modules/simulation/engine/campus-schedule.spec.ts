import {
  ARRIVAL_FROM_MIN,
  ARRIVAL_TO_MIN,
  DEPARTURE_FROM_MIN,
  DEPARTURE_TO_MIN,
  MIN_STAY_MIN,
  SLOT_MINUTES,
  STAY_COUNTS,
  sampleStay,
} from './campus-schedule';
import { createRandom } from './population';

const SAMPLES = 20_000;

const total = STAY_COUNTS.flat().reduce((sum, count) => sum + count, 0);

// Parte de la tabla en las casillas que cumplen la condición
function tableShare(
  isIncluded: (arrivalSlot: number, departureSlot: number) => boolean,
): number {
  let inRange = 0;
  STAY_COUNTS.forEach((row, arrivalSlot) =>
    row.forEach((count, departureSlot) => {
      if (isIncluded(arrivalSlot, departureSlot)) inRange += count;
    }),
  );
  return inRange / total;
}

const arrivalSlotOf = (minute: number) =>
  Math.floor((minute - ARRIVAL_FROM_MIN) / SLOT_MINUTES);
const departureSlotOf = (minute: number) =>
  Math.floor((minute - DEPARTURE_FROM_MIN) / SLOT_MINUTES);

describe('campus schedule (wifi of the UAL)', () => {
  it('has a 28 x 28 table of 30-minute slots', () => {
    expect(STAY_COUNTS).toHaveLength(28);
    for (const row of STAY_COUNTS) expect(row).toHaveLength(28);
    expect(ARRIVAL_TO_MIN).toBe(21 * 60);
    expect(DEPARTURE_TO_MIN).toBe(22 * 60);
  });

  it('only has stays that allow the minimum stay', () => {
    STAY_COUNTS.forEach((row, arrivalSlot) =>
      row.forEach((count, departureSlot) => {
        const arrivalStart = ARRIVAL_FROM_MIN + arrivalSlot * SLOT_MINUTES;
        const departureEnd =
          DEPARTURE_FROM_MIN + (departureSlot + 1) * SLOT_MINUTES;
        if (departureEnd - arrivalStart <= MIN_STAY_MIN) {
          expect(count).toBe(0);
        }
      }),
    );
  });

  it('draws arrival and departure together, with the shape of the table', () => {
    const random = createRandom(7);
    const stays = Array.from({ length: SAMPLES }, () => sampleStay(random));
    const share = (
      isIncluded: (arrivalSlot: number, departureSlot: number) => boolean,
    ) =>
      stays.filter(({ arrivalMin, departureMin }) =>
        isIncluded(arrivalSlotOf(arrivalMin), departureSlotOf(departureMin)),
      ).length / SAMPLES;
    // Llegan de 8:00 a 10:00 y se van de 12:00 a 14:00 (clases de mañana)
    const morning = (a: number, d: number) =>
      a >= 2 && a < 6 && d >= 8 && d < 12;
    // Llegan de 8:00 a 12:00 y se van a partir de las 18:00 (alargan)
    const longDay = (a: number, d: number) => a >= 2 && a < 10 && d >= 20;

    expect(share(morning)).toBeCloseTo(tableShare(morning), 1);
    expect(share(longDay)).toBeCloseTo(tableShare(longDay), 1);
  });

  it('keeps every stay inside the day and at least the minimum stay long', () => {
    const random = createRandom(11);
    for (let i = 0; i < SAMPLES; i += 1) {
      const { arrivalMin, departureMin } = sampleStay(random);
      expect(arrivalMin).toBeGreaterThanOrEqual(ARRIVAL_FROM_MIN);
      expect(arrivalMin).toBeLessThan(ARRIVAL_TO_MIN);
      expect(departureMin).toBeGreaterThanOrEqual(arrivalMin + MIN_STAY_MIN);
      expect(departureMin).toBeLessThan(DEPARTURE_TO_MIN);
    }
  });

  it('gives the same stays with the same seed', () => {
    const first = createRandom(3);
    const second = createRandom(3);
    const stays = (random: () => number) =>
      Array.from({ length: 50 }, () => sampleStay(random));

    expect(stays(first)).toEqual(stays(second));
  });
});
