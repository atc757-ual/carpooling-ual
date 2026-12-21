import type { ScenarioConfig } from '../scenario-config';
import { tallyLeg } from './leg-tally';
import {
  createDayRandom,
  createRandom,
  generatePopulation,
} from './population';
import {
  AFTERNOON_SHIFT,
  MORNING_SHIFT,
  STAFF_CAR_SHARE,
  STAFF_OCCUPANCY,
  STAFF_USERS,
  sampleStaffStay,
  staffCarUsersOf,
} from './staff';

const SAMPLES = 10_000;

function config(parameters: Record<string, unknown> = {}): ScenarioConfig {
  return {
    code: 'S0',
    name: 'Base',
    users: 1000,
    adoptionRate: 0,
    modalSplit: { own_car: 0, public_transport: 1 },
    timeWindowMin: 15,
    parameters,
  };
}

describe('staff', () => {
  it('takes the staff of the UAL by car, or the one of the scenario', () => {
    expect(staffCarUsersOf(config())).toBe(
      Math.round(STAFF_USERS * STAFF_CAR_SHARE),
    );
    expect(staffCarUsersOf(config({ staffUsers: 100 }))).toBe(82);
    expect(staffCarUsersOf(config({ staffUsers: 0 }))).toBe(0);
    expect(staffCarUsersOf(config({ staffUsers: -5 }))).toBe(
      Math.round(STAFF_USERS * STAFF_CAR_SHARE),
    );
  });

  it('draws 80 % morning shifts, half an hour around the survey times', () => {
    const random = createRandom(4);
    const stays = Array.from({ length: SAMPLES }, () =>
      sampleStaffStay(random, config()),
    );
    const isMorning = ({ arrivalMin }: { arrivalMin: number }) =>
      arrivalMin < 12 * 60;

    expect(stays.filter(isMorning).length / SAMPLES).toBeCloseTo(0.8, 1);
    for (const stay of stays) {
      const shift = isMorning(stay) ? MORNING_SHIFT : AFTERNOON_SHIFT;
      expect(Math.abs(stay.arrivalMin - shift.arrivalMin)).toBeLessThanOrEqual(
        30,
      );
      expect(
        Math.abs(stay.departureMin - shift.departureMin),
      ).toBeLessThanOrEqual(30);
    }
  });

  it('takes the morning share of the scenario (sensitivity)', () => {
    const random = createRandom(4);
    const allAfternoon = Array.from({ length: 200 }, () =>
      sampleStaffStay(random, config({ staffMorningShare: 0 })),
    );

    expect(allAfternoon.every(({ arrivalMin }) => arrivalMin > 16 * 60)).toBe(
      true,
    );
  });

  it('adds the staff to the population, with its own people per car', () => {
    const population = generatePopulation(
      config({ staffUsers: 100 }),
      createDayRandom(1),
    );

    expect(population.soloCommuters).toHaveLength(82);
    for (const commuter of population.soloCommuters) {
      expect(commuter.id).toMatch(/^s-/);
      expect(commuter.occupancy).toBe(STAFF_OCCUPANCY);
    }
  });

  it('counts the cars of the staff at 1.32 people per car', () => {
    const population = generatePopulation(
      config({ staffUsers: 100 }),
      createDayRandom(1),
    );
    const tally = tallyLeg('to-campus', population, {
      unmatched: [],
      sharedIds: new Set(),
    });

    expect(tally.vehicles).toBeCloseTo(82 / STAFF_OCCUPANCY);
  });
});
