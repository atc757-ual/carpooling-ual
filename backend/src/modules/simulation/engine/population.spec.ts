import type { ScenarioConfig } from '../scenario-config';
import {
  ARRIVAL_FROM_MIN,
  ARRIVAL_TO_MIN,
  createDayRandom,
  generatePopulation,
} from './population';

// El núcleo más lejano de la encuesta (Carboneras) está a unos 49 km en línea
// recta, más su radio
const MAX_ORIGIN_KM = 52;

function config(overrides: Partial<ScenarioConfig> = {}): ScenarioConfig {
  return {
    code: 'S1',
    name: 'Test',
    users: 1000,
    adoptionRate: 0.3,
    modalSplit: { own_car: 0.3, public_transport: 0.7 },
    timeWindowMin: 15,
    // Solo alumnos: el personal (staff.ts) se prueba aparte
    ...overrides,
    parameters: { staffUsers: 0, ...overrides.parameters },
  };
}

describe('generatePopulation', () => {
  it('takes the car users and splits the adopters into drivers and passengers', () => {
    const { drivers, passengers, soloCommuters } = generatePopulation(
      config(),
      createDayRandom(1),
    );

    expect(drivers.length + passengers.length + soloCommuters.length).toBe(300);
    const adopters = drivers.length + passengers.length;
    expect(adopters).toBeGreaterThan(60);
    expect(adopters).toBeLessThan(120);
    expect(drivers.length).toBeLessThan(passengers.length);
    expect(drivers.every((driver) => driver.seats === 3)).toBe(true);
  });

  it('takes the occupancy without the app of the students from the scenario, and 1.2 without it or below one person', () => {
    const occupancies = (parameters: Record<string, unknown>) =>
      new Set(
        generatePopulation(
          config({ parameters }),
          createDayRandom(1),
        ).soloCommuters.map(({ occupancy }) => occupancy),
      );

    expect(occupancies({})).toEqual(new Set([1.2]));
    expect(occupancies({ baselineOccupancy: 1.97 })).toEqual(new Set([1.97]));
    expect(occupancies({ baselineOccupancy: 0.5 })).toEqual(new Set([1.2]));
    // El personal mantiene su dato de la encuesta
    const withStaff = generatePopulation(
      config({ parameters: { staffUsers: 200, baselineOccupancy: 1.97 } }),
      createDayRandom(1),
    ).soloCommuters.map(({ occupancy }) => occupancy);
    expect(new Set(withStaff)).toEqual(new Set([1.97, 1.32]));
  });

  it('moves adopters between drivers and passengers with driverShare, without changing who they are', () => {
    const split = (driverShare?: number) => {
      const parameters = driverShare === undefined ? {} : { driverShare };
      const { drivers, passengers } = generatePopulation(
        config({ parameters }),
        createDayRandom(1),
      );
      const ids = (people: readonly { id: string }[]) =>
        people.map(({ id }) => id);
      return {
        drivers: ids(drivers),
        adopters: [...ids(drivers), ...ids(passengers)].sort(),
      };
    };
    const reference = split();

    expect(split(0.4)).toEqual(reference);
    // Fuera de rango, el de por defecto
    expect(split(1.5)).toEqual(reference);
    for (const share of [0.2, 0.5]) {
      expect(split(share).adopters).toEqual(reference.adopters);
    }
    expect(split(0.2).drivers.length).toBeLessThan(reference.drivers.length);
    expect(split(0.5).drivers).toEqual(
      expect.arrayContaining(reference.drivers),
    );
    expect(split(0.5).drivers.length).toBeGreaterThan(reference.drivers.length);
  });

  it('keeps arrivals in the day and origins in the towns of the survey', () => {
    const { soloCommuters } = generatePopulation(config(), createDayRandom(2));

    for (const commuter of soloCommuters) {
      expect(commuter.desiredArrivalMin).toBeGreaterThanOrEqual(
        ARRIVAL_FROM_MIN,
      );
      expect(commuter.desiredArrivalMin).toBeLessThan(ARRIVAL_TO_MIN);
      expect(
        Math.hypot(commuter.origin.x, commuter.origin.y),
      ).toBeLessThanOrEqual(MAX_ORIGIN_KM);
      expect(commuter.windowMin).toBe(15);
    }
  });

  it('gives the same people with the same seed, whatever the adoption', () => {
    const shared = generatePopulation(config(), createDayRandom(3));
    const baseline = generatePopulation(
      config({ adoptionRate: 0 }),
      createDayRandom(3),
    );

    expect(baseline.drivers).toHaveLength(0);
    expect(baseline.passengers).toHaveLength(0);
    const byId = new Map(baseline.soloCommuters.map((c) => [c.id, c]));
    for (const passenger of shared.passengers) {
      expect(byId.get(passenger.id)).toEqual(passenger);
    }
  });

  // Semillas emparejadas (sección 11 de la memoria): lo que sortea el escenario
  // no cambia a las personas, ni quién se apunta ni su papel
  it.each([
    { code: 'S3', parameters: { timeWindowRangeMin: [5, 60] } },
    { code: 'S4', parameters: { vehicleCapacities: [2, 3, 4, 6] } },
  ])('gives $code the same people as S1 with the same seed', (scenario) => {
    const peopleOf = (overrides: Partial<ScenarioConfig>) => {
      const { drivers, passengers, soloCommuters } = generatePopulation(
        config(overrides),
        createDayRandom(3),
      );
      return [drivers, passengers, soloCommuters].map((group) =>
        group.map((person) => ({
          id: person.id,
          origin: person.origin,
          arrival: person.desiredArrivalMin,
          departure: person.desiredDepartureMin,
        })),
      );
    };

    expect(peopleOf(scenario)).toEqual(peopleOf({}));
  });

  it('draws each window (S3) and each capacity (S4) from the scenario', () => {
    const { drivers, passengers, soloCommuters } = generatePopulation(
      config({
        adoptionRate: 1,
        parameters: { timeWindowRangeMin: [5, 60], vehicleCapacities: [2, 6] },
      }),
      createDayRandom(4),
    );

    expect(soloCommuters).toHaveLength(0);
    const windows = [...drivers, ...passengers].map((c) => c.windowMin);
    expect(Math.min(...windows)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...windows)).toBeLessThanOrEqual(60);
    expect(new Set(drivers.map((d) => d.seats))).toEqual(new Set([1, 5]));
  });

  it('marks everybody with the one-sided window only in its scenario (S6)', () => {
    const adopters = (parameters: ScenarioConfig['parameters']) => {
      const { drivers, passengers } = generatePopulation(
        config({ parameters }),
        createDayRandom(4),
      );
      return [...drivers, ...passengers];
    };
    const ids = (people: readonly { id: string }[]) => people.map((c) => c.id);

    const oneSided = adopters({ oneSidedWindow: true });
    expect(oneSided.length).toBeGreaterThan(0);
    expect(oneSided.every((c) => c.isOneSidedWindow === true)).toBe(true);
    expect(adopters({}).some((c) => 'isOneSidedWindow' in c)).toBe(false);
    expect(ids(oneSided)).toEqual(ids(adopters({})));
  });

  it('keeps the same people when every car has the same capacity', () => {
    const origins = (parameters: ScenarioConfig['parameters']) => {
      const { drivers, passengers } = generatePopulation(
        config({ parameters }),
        createDayRandom(4),
      );
      return [...drivers, ...passengers].map(({ id, origin }) => [id, origin]);
    };

    expect(origins({ vehicleCapacities: [5] })).toEqual(origins({}));
  });

  it('has no car users without the own_car share', () => {
    const population = generatePopulation(
      config({ modalSplit: { public_transport: 1 } }),
      createDayRandom(5),
    );

    expect(population.soloCommuters).toHaveLength(0);
  });

  it('adds who comes by another mode and joins, without changing the car users', () => {
    const withOthers = generatePopulation(
      config({
        parameters: { nonCarAdoptionRate: 0.2, nonCarDriverShare: 0.1 },
      }),
      createDayRandom(6),
    );
    const carOnly = generatePopulation(config(), createDayRandom(6));
    const isOther = (commuter: { isOtherMode?: boolean }): boolean =>
      commuter.isOtherMode === true;

    // Los de coche, los mismos (se generan antes)
    expect(withOthers.soloCommuters).toEqual(carOnly.soloCommuters);
    expect(withOthers.drivers.filter((d) => !isOther(d))).toEqual(
      carOnly.drivers,
    );
    // De los 700 de otros modos, se apunta en torno al 20 %, casi todos como
    // pasajeros; quien no se apunta no cuenta (sigue en su modo)
    const otherPassengers = withOthers.passengers.filter(isOther);
    const otherDrivers = withOthers.drivers.filter(isOther);
    expect(otherPassengers.length + otherDrivers.length).toBeGreaterThan(100);
    expect(otherPassengers.length + otherDrivers.length).toBeLessThan(180);
    expect(otherDrivers.length).toBeLessThan(otherPassengers.length / 4);
    expect(withOthers.soloCommuters.some(isOther)).toBe(false);
  });

  it('keeps the population of always without the other modes assumption', () => {
    const population = generatePopulation(
      config({ parameters: { nonCarDriverShare: 0.5 } }),
      createDayRandom(7),
    );

    expect(population).toEqual(
      generatePopulation(config(), createDayRandom(7)),
    );
  });
});
