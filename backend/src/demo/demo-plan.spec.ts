import { isValidPlate, normalizePlate } from '../modules/users/vehicle-plate';
import {
  DEMO_WEEKDAYS,
  LIVE_DRIVER_EMAIL,
  LIVE_DRIVER_INDEX,
  MAX_DEMO_DRIVERS,
  MAX_DEMO_START_DAYS,
  atMinute,
  demoDriverPlans,
  demoDrivers,
  demoPlate,
  demoStart,
  demoWeekdays,
  distanceM,
  localDate,
  pointsAlong,
  seededRandom,
  type LngLat,
} from './demo-plan';

// Sábado 19/12/2026 a las 16:00 (hora local)
const NOW = new Date(2026, 11, 19, 16, 0);

describe('demo plan', () => {
  describe('pointsAlong', () => {
    const path: LngLat[] = [
      [-2.5, 36.8],
      [-2.49, 36.8],
      [-2.49, 36.81],
    ];

    it('starts and ends at the ends of the route', () => {
      const points = pointsAlong(path, 200);

      expect(points[0]).toEqual(path[0]);
      expect(points[points.length - 1]).toEqual(path[2]);
    });

    it('puts the points a step apart along a straight stretch', () => {
      const straight: LngLat[] = [
        [-2.5, 36.8],
        [-2.48, 36.8],
      ];
      const points = pointsAlong(straight, 200);

      for (let i = 1; i < points.length - 1; i++) {
        expect(distanceM(points[i - 1], points[i])).toBeCloseTo(200, -1);
      }
      const lastStep = distanceM(
        points[points.length - 2],
        points[points.length - 1],
      );
      expect(lastStep).toBeLessThanOrEqual(200);
    });

    it('handles an empty route and a single point', () => {
      expect(pointsAlong([], 200)).toEqual([]);
      expect(pointsAlong([[-2.5, 36.8]], 200)).toEqual([[-2.5, 36.8]]);
    });
  });

  it('measures one degree of latitude as about 111 km', () => {
    expect(distanceM([-2.5, 36], [-2.5, 37]) / 1000).toBeCloseTo(111.2, 0);
  });

  it('gives valid Spanish plates that never repeat', () => {
    const plates = Array.from({ length: MAX_DEMO_DRIVERS }, (_, index) =>
      normalizePlate(demoPlate(index)),
    );

    expect(plates.every((plate) => isValidPlate(plate))).toBe(true);
    expect(new Set(plates).size).toBe(plates.length);
  });

  it('gives each driver a unique demo email', () => {
    const drivers = demoDrivers(1000);

    expect(drivers[0].email).toBe('demo.conductor0001@ual.es');
    expect(drivers[LIVE_DRIVER_INDEX].email).toBe(LIVE_DRIVER_EMAIL);
    expect(new Set(drivers.map(({ email }) => email)).size).toBe(1000);
  });

  describe('demoDriverPlans', () => {
    const plans = demoDriverPlans(500, 5);

    it('gives the same demo every time', () => {
      expect(demoDriverPlans(500, 5)).toEqual(plans);
    });

    it('keeps days, times, parkings and seats in range', () => {
      for (const plan of plans) {
        expect(plan.dayIndexes.length).toBeGreaterThanOrEqual(1);
        expect(plan.dayIndexes.length).toBeLessThanOrEqual(4);
        expect(new Set(plan.dayIndexes).size).toBe(plan.dayIndexes.length);
        expect([...plan.dayIndexes].sort((a, b) => a - b)).toEqual(
          plan.dayIndexes,
        );
        expect(plan.dayIndexes.every((day) => day < DEMO_WEEKDAYS)).toBe(true);
        // Llegadas de 7:45 a 18:00 y vueltas de 13:00 a 21:00, de 5 en 5
        expect(plan.arrivalMinute).toBeGreaterThanOrEqual(7 * 60 + 45);
        expect(plan.arrivalMinute).toBeLessThanOrEqual(18 * 60);
        expect(plan.departureMinute).toBeGreaterThanOrEqual(13 * 60);
        expect(plan.departureMinute).toBeLessThanOrEqual(21 * 60);
        expect(plan.arrivalMinute % 5).toBe(0);
        expect(plan.departureMinute % 5).toBe(0);
        expect(plan.parkingIndex).toBeLessThan(5);
        expect(plan.seats).toBeGreaterThanOrEqual(1);
        expect(plan.seats).toBeLessThanOrEqual(4);
      }
    });
  });

  it('skips weekends and includes the first day when it is a weekday', () => {
    const fromSaturday = demoWeekdays(new Date(2026, 11, 19));
    const fromMonday = demoWeekdays(new Date(2026, 11, 21));

    expect(fromSaturday.map(localDate)).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
    ]);
    expect(fromMonday[0]).toEqual(new Date(2026, 11, 21));
    expect(
      [...fromSaturday, ...fromMonday].every(
        (day) => day.getDay() !== 0 && day.getDay() !== 6,
      ),
    ).toBe(true);
  });

  describe('demoStart', () => {
    it('starts tomorrow by default', () => {
      expect(demoStart(NOW)).toEqual(new Date(2026, 11, 20));
    });

    it('accepts a date within reach', () => {
      expect(demoStart(NOW, '2026-12-28')).toEqual(new Date(2026, 11, 28));
    });

    it.each([
      ['today', '2026-12-19'],
      ['too far ahead', '2027-01-20'],
      ['a date that does not exist', '2026-02-30'],
      ['another format', '28/12/2026'],
    ])('rejects %s', (_, raw) => {
      expect(() => demoStart(NOW, raw)).toThrow('--start');
    });

    it(`accepts up to ${MAX_DEMO_START_DAYS} days ahead`, () => {
      expect(demoStart(NOW, '2027-01-09')).toEqual(new Date(2027, 0, 9));
      expect(() => demoStart(NOW, '2027-01-10')).toThrow('--start');
    });
  });

  it('writes local dates and sets the time of day', () => {
    const day = new Date(2026, 0, 5);

    expect(localDate(day)).toBe('2026-01-05');
    expect(atMinute(day, 8 * 60 + 45)).toEqual(new Date(2026, 0, 5, 8, 45));
  });

  it('repeats the same random sequence for the same seed', () => {
    const first = seededRandom(7);
    const second = seededRandom(7);
    const values = Array.from({ length: 100 }, () => first());

    expect(values).toEqual(Array.from({ length: 100 }, () => second()));
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
  });
});
