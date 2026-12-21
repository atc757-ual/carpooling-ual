import { liveTwin } from '../../digital-twin/model/live-twin.testing';
import { protectSnapshot } from '../../digital-twin/model/twin-snapshot-privacy';
import type { SimulationJob } from '../runner/simulation-runner';
import type { ScenarioConfig } from '../scenario-config';
import { agentReplica, detourWeightOf, simulateDay } from './agent-replica';
import { SLOT_COUNT } from './day-slots';
import { BASELINE_OCCUPANCY, createDayRandom } from './population';
import { twinTripsOf } from './twin-offers';
import type { SystemTwinSnapshot } from '../../digital-twin/model/twin-snapshot';
import {
  CAMPUS_PARKING,
  copiedTrip,
  ROQUETAS,
  snapshotWith,
} from './twin-offers.testing';

const point = (longitude: number, latitude: number) => ({
  type: 'Point' as const,
  coordinates: [longitude, latitude] as [number, number],
});

const BASELINE: ScenarioConfig = {
  code: 'S0',
  name: 'Base',
  users: 600,
  adoptionRate: 0,
  modalSplit: { own_car: 0.3, public_transport: 0.5, other: 0.2 },
  timeWindowMin: 15,
  // Solo alumnos: el personal (staff.ts) se prueba aparte
  parameters: { staffUsers: 0 },
};

function job(scenario: Partial<ScenarioConfig> = {}): SimulationJob {
  return {
    runId: 'run-1',
    replicas: 3,
    seed: 11,
    baseline: BASELINE,
    scenario: {
      ...BASELINE,
      code: 'S1',
      adoptionRate: 0.5,
      ...scenario,
      parameters: { ...BASELINE.parameters, ...scenario.parameters },
    },
  };
}

// Todo salvo el tiempo medido del matching, que depende de la máquina
function withoutTiming(
  metrics: ReturnType<typeof agentReplica>,
): Omit<ReturnType<typeof agentReplica>, 'matchingP95Ms'> {
  const { matchingP95Ms, ...rest } = metrics;
  expect(matchingP95Ms).toBeGreaterThanOrEqual(0);
  return rest;
}

describe('detourWeightOf', () => {
  it('takes the weight of the detour of the scenario, or the one of the platform', () => {
    const withWeight = (detourWeight: unknown) => ({
      ...BASELINE,
      parameters: { detourWeight },
    });

    expect(detourWeightOf(withWeight(0.8))).toBe(0.8);
    expect(detourWeightOf(BASELINE)).toBe(0.6);
    expect(detourWeightOf(withWeight(1.5))).toBe(0.6);
    expect(detourWeightOf(withWeight('heavy'))).toBe(0.6);
  });
});

describe('simulateDay', () => {
  it('without adoption, every car user drives as today, there and back', () => {
    const day = simulateDay(BASELINE, createDayRandom(1));

    expect(day.people).toBe(180);
    // 180 personas a 1,2 por coche, a la ida y a la vuelta
    const perLeg = 180 / BASELINE_OCCUPANCY;
    expect(day.vehicles).toBeCloseTo(2 * perLeg);
    expect(day.returnVehicles).toBeCloseTo(perLeg);
    expect(day.passengers).toBe(0);
    expect(day.vehiclesBySlot).toHaveLength(SLOT_COUNT);
    expect(day.vehiclesBySlot.reduce((sum, v) => sum + v, 0)).toBeCloseTo(
      2 * perLeg,
    );
    expect(day.trips).toEqual({ finished: 0, expired: 0, cancelled: 0 });
  });

  it('shares cars and covers part of the passengers', () => {
    const day = simulateDay(
      { ...BASELINE, adoptionRate: 0.5 },
      createDayRandom(1),
    );

    expect(day.coveredPassengers).toBeGreaterThan(0);
    expect(day.coveredPassengers).toBeLessThanOrEqual(day.passengers);
    expect(day.vehicles).toBeLessThan(300);
  });

  it('lets a car user without an outbound seat drive back instead of asking for a return seat', () => {
    // Sin conductores, nadie consigue plaza a la ida: todos van y vuelven en
    // su coche, como si no se hubieran apuntado
    const config = {
      ...BASELINE,
      adoptionRate: 0.5,
      parameters: { ...BASELINE.parameters, driverShare: 0 },
    };
    const day = simulateDay(config, createDayRandom(1));
    const withoutAdoption = simulateDay(BASELINE, createDayRandom(1));

    expect(day.coveredPassengers).toBe(0);
    // Solo piden plaza a la ida: nadie llegó de pasajero
    expect(day.passengers).toBeGreaterThan(0);
    expect(day.passengers).toBeLessThan(day.people);
    expect(day.strandedPassengers).toBe(0);
    expect(day.vehicles).toBeCloseTo(withoutAdoption.vehicles);
  });

  it('counts the passengers left without a way back, at most those who came as passengers', () => {
    const config = { ...BASELINE, users: 3000, adoptionRate: 0.5 };
    const day = simulateDay(config, createDayRandom(4));

    expect(day.strandedPassengers).toBeGreaterThanOrEqual(0);
    expect(day.strandedPassengers).toBeLessThanOrEqual(day.coveredPassengers);
    // Todos los núcleos de origen tienen bus: todos vuelven en él
    expect(day.busReturnPassengers).toBe(day.strandedPassengers);
  });

  it('applies the return rule to the staff and the other modes too', () => {
    const config = {
      ...BASELINE,
      users: 3000,
      adoptionRate: 0.5,
      parameters: { staffUsers: 400, nonCarAdoptionRate: 0.3 },
    };
    const day = simulateDay(config, createDayRandom(5));

    expect(day.strandedPassengers).toBeLessThanOrEqual(day.coveredPassengers);
    expect(day.busReturnPassengers).toBe(day.strandedPassengers);
    // Los de otros modos piden los dos tramos y nunca cuentan sin vuelta
    expect(day.otherModePassengers % 2).toBe(0);
  });

  it('ends each driver trip as on the platform: done with passengers or expired', () => {
    const config = { ...BASELINE, users: 3000, adoptionRate: 0.5 };
    const day = simulateDay(config, createDayRandom(2));
    const drivers = day.trips.finished + day.trips.expired;

    expect(day.trips.finished).toBeGreaterThan(0);
    expect(day.trips.expired).toBeGreaterThan(0);
    expect(day.trips.cancelled).toBe(0);
    // Cada conductor publica un viaje a la ida y otro a la vuelta
    expect(drivers % 2).toBe(0);

    const s5 = simulateDay(
      {
        ...config,
        parameters: { ...config.parameters, cancellationRate: 0.5 },
      },
      createDayRandom(2),
    );
    expect(s5.trips.cancelled).toBeGreaterThan(0);
    expect(s5.trips.finished + s5.trips.expired + s5.trips.cancelled).toBe(
      drivers,
    );
  });

  it('takes the pickup mode and how far drivers go out of the way from the scenario', () => {
    const config = { ...BASELINE, users: 3000, adoptionRate: 0.5 };
    const covered = (parameters: Record<string, unknown>): number =>
      simulateDay({ ...config, parameters }, createDayRandom(3))
        .coveredPassengers;

    const byDefault = covered({});
    expect(covered({ maxDetourM: 150 })).toBeLessThan(byDefault);
    expect(covered({ maxDetourM: 500 })).toBeGreaterThan(byDefault);
    // Con paradas se camina hasta 800 m: cambia quién encaja a la ida
    expect(covered({ pickupMode: 'stops' })).not.toBe(byDefault);
  });
});

// Una copia con viajes reales de ida y de vuelta en las 24 h siguientes, desde
// varios puntos del área de Almería y a distintas horas (paso 2b)
function copyWithRealTrips(): SystemTwinSnapshot {
  const homes = [ROQUETAS, point(-2.46, 36.84), point(-2.55, 36.86)];
  const trips = Array.from({ length: 30 }, (_, index) => {
    const home = homes[index % homes.length];
    const isBack = index % 2 === 1;
    const hour = isBack ? 12 + (index % 8) : 6 + (index % 3);
    return copiedTrip({
      id: `viaje-${index + 1}`,
      departureAt: `2026-12-05T${String(hour).padStart(2, '0')}:${String((index * 7) % 60).padStart(2, '0')}:00.000Z`,
      route: {
        origin: isBack ? CAMPUS_PARKING : home,
        destination: isBack ? home : CAMPUS_PARKING,
        stops: [],
        track: [],
        trackPoints: 0,
        travelledKm: 0,
      },
    });
  });
  return snapshotWith(trips);
}

describe('agentReplica', () => {
  // Parte de la copia del gemelo vivo; sin viajes que servir en las 24 h
  // siguientes (el publicado salió antes de la copia), las métricas son las
  // de siempre con la misma semilla
  it('starts from the copy of the live twin without changing the metrics', () => {
    const twinSnapshot = protectSnapshot(
      liveTwin().snapshot(new Date('2026-11-28T08:46:00Z')),
    );

    expect(withoutTiming(agentReplica({ ...job(), twinSnapshot }, 0))).toEqual(
      withoutTiming(agentReplica(job(), 0)),
    );
  });

  it('ignores the real trips of the copy when the scenario turns them off', () => {
    const twinSnapshot = copyWithRealTrips();
    const off = job({ parameters: { twinOffers: 'off' } });

    expect(withoutTiming(agentReplica({ ...off, twinSnapshot }, 0))).toEqual(
      withoutTiming(agentReplica(off, 0)),
    );
  });

  it('offers the real trips of the copy in place of generator drivers', () => {
    const twinSnapshot = copyWithRealTrips();
    const without = agentReplica(job(), 0);
    const replaced = agentReplica({ ...job(), twinSnapshot }, 0);

    // S0 no cambia (no hay pasajeros) y la oferta total tampoco: solo dónde y
    // cuándo salen los conductores sustituidos
    expect(replaced.baselineVehiclesUsed).toBe(without.baselineVehiclesUsed);
    expect(withoutTiming(replaced)).not.toEqual(withoutTiming(without));
    // Lo que aportan los viajes reales: sin copia, nada
    expect(without.realTrips).toEqual({
      offeredTrips: 0,
      usedTrips: 0,
      coveredTrips: 0,
      coveredSharePct: 0,
    });
    const real = replaced.realTrips;
    expect(real?.offeredTrips).toBeGreaterThan(0);
    expect(real?.offeredTrips).toBeLessThanOrEqual(30);
    expect(real?.usedTrips).toBeLessThanOrEqual(real?.offeredTrips ?? 0);
    expect(real?.coveredTrips).toBeGreaterThanOrEqual(real?.usedTrips ?? 0);
    expect(real?.coveredSharePct).toBeLessThanOrEqual(100);
    expect(withoutTiming(agentReplica({ ...job(), twinSnapshot }, 0))).toEqual(
      withoutTiming(replaced),
    );
  });

  it('adds the real trips as extra offer without counting their cars', () => {
    const twinSnapshot = copyWithRealTrips();
    const add = job({ parameters: { twinOffers: 'add' } });
    const without = agentReplica(add, 0);
    const added = agentReplica({ ...add, twinSnapshot }, 0);

    expect(added.baselineVehiclesUsed).toBe(without.baselineVehiclesUsed);
    expect(added.requestsCoveredPct).toBeGreaterThan(
      without.requestsCoveredPct,
    );
    expect(added.vehiclesUsed).toBeLessThan(without.vehiclesUsed);
    // Uno por viaje real que sale en las 24 h siguientes a la copia, y alguno
    // lleva pasajeros
    expect(added.realTrips?.offeredTrips).toBe(
      twinTripsOf(twinSnapshot).length,
    );
    expect(added.realTrips?.coveredTrips).toBeGreaterThan(0);
  });

  it('is reproducible with the same seed', () => {
    expect(withoutTiming(agentReplica(job(), 0))).toEqual(
      withoutTiming(agentReplica(job(), 0)),
    );
    expect(agentReplica(job(), 1).seed).toBe(12);
  });

  it('compares with the baseline of the same people', () => {
    const metrics = agentReplica(job(), 0);

    const perLeg = 180 / BASELINE_OCCUPANCY;
    expect(metrics.baselineVehiclesUsed).toBe(Math.round(2 * perLeg));
    expect(metrics.returnBaselineVehiclesUsed).toBe(Math.round(perLeg));
    expect(metrics.returnVehiclesUsed).toBeLessThanOrEqual(Math.round(perLeg));
    expect(metrics.baselineAverageOccupancy).toBe(BASELINE_OCCUPANCY);
    expect(metrics.vehiclesAvoidedPct).toBeGreaterThan(0);
    expect(metrics.averageOccupancy).toBeGreaterThan(BASELINE_OCCUPANCY);
    expect(metrics.recoveryPct).toBeNull();
    expect(metrics.vehiclesBySlot).toHaveLength(SLOT_COUNT);
    expect(metrics.trips?.finished).toBeGreaterThanOrEqual(0);
  });

  // Semillas emparejadas entre escenarios (sección 11 de la memoria): con la
  // misma semilla, la base de cualquier escenario es la ejecución de S0
  it('pairs every scenario with the S0 run of the same seed', () => {
    const s0 = agentReplica({ ...job(), scenario: BASELINE }, 4);
    const s1 = agentReplica(job(), 4);
    const s3 = agentReplica(
      job({ code: 'S3', parameters: { timeWindowRangeMin: [5, 60] } }),
      4,
    );

    expect(s1.seed).toBe(s0.seed);
    expect(s1.baselineVehiclesUsed).toBe(s0.vehiclesUsed);
    expect(s3.baselineVehiclesUsed).toBe(s0.vehiclesUsed);
    expect(s1.baselineVehiclesBySlot).toEqual(s0.vehiclesBySlot);
  });

  it('measures the recovery when drivers cancel (S5)', () => {
    const metrics = agentReplica(
      job({ parameters: { cancellationRate: 0.5 } }),
      0,
    );

    expect(metrics.recoveryPct).toBeGreaterThanOrEqual(0);
    expect(metrics.recoveryPct).toBeLessThanOrEqual(100);
  });

  it('runs the delayed day with and without the twin only with incidents (HE2)', () => {
    const s5 = agentReplica(job({ parameters: { cancellationRate: 0.1 } }), 0);
    const ablation = s5.twinAblation;

    expect(agentReplica(job(), 0).twinAblation).toBeNull();
    expect(ablation).not.toBeNull();
    // Los mismos retrasos y búsquedas en las dos variantes: nadie encuentra
    // más viajes de los que busca
    for (const variant of [ablation?.withTwin, ablation?.withoutTwin]) {
      expect(variant?.relocated ?? 0).toBeLessThanOrEqual(
        ablation?.searchedPassengers ?? 0,
      );
    }
    expect(ablation?.searchedPassengers).toBeLessThanOrEqual(
      ablation?.affectedPassengers ?? 0,
    );
  });

  it('counts a full recovery when nobody is affected', () => {
    const metrics = agentReplica(
      job({ adoptionRate: 0, parameters: { cancellationRate: 0.1 } }),
      0,
    );

    expect(metrics).toMatchObject({
      recoveryPct: 100,
      requestsCoveredPct: 0,
      vehiclesAvoidedPct: 0,
    });
  });

  it('has nothing to compare without car users', () => {
    const empty = { modalSplit: { public_transport: 1 } };
    const metrics = agentReplica(
      { ...job(empty), baseline: { ...BASELINE, ...empty } },
      0,
    );

    expect(metrics).toMatchObject({
      vehiclesUsed: 0,
      vehiclesAvoidedPct: 0,
      averageOccupancy: 0,
      baselineAverageOccupancy: 0,
      matchingP95Ms: 0,
    });
  });

  it('gives the same as always, with nobody from other modes, without their assumption', () => {
    const metrics = agentReplica(job(), 0);

    expect(metrics.otherMode).toEqual({
      passengerTrips: 0,
      coveredTrips: 0,
      coveredPct: 0,
      addedVehicles: 0,
      minutesSavedPerTrip: 0,
    });
  });

  // Quien iba en bus y consigue plaza no deja ningún coche; quien se queda
  // sin ella sigue en su modo (no suma coche). Solo los que conducen suman
  it('counts who comes by another mode as passengers, with no car of their own', () => {
    const passengersOnly = agentReplica(
      job({ parameters: { nonCarAdoptionRate: 0.3 } }),
      0,
    );
    const carOnly = agentReplica(job(), 0);

    expect(passengersOnly.otherMode?.passengerTrips).toBeGreaterThan(0);
    expect(passengersOnly.otherMode?.coveredTrips).toBeGreaterThan(0);
    expect(passengersOnly.otherMode?.addedVehicles).toBe(0);
    // Colaboración: llegan antes que en el bus de su núcleo
    expect(passengersOnly.otherMode?.minutesSavedPerTrip).toBeGreaterThan(0);
    expect(passengersOnly.baselineVehiclesUsed).toBe(
      carOnly.baselineVehiclesUsed,
    );
    // Ocupan plazas de coches que van igualmente: sube la ocupación
    expect(passengersOnly.averageOccupancy).toBeGreaterThan(
      carOnly.averageOccupancy,
    );
  });

  it('adds the cars of who comes by another mode and drives with passengers', () => {
    const metrics = agentReplica(
      job({
        parameters: { nonCarAdoptionRate: 0.3, nonCarDriverShare: 1 },
      }),
      0,
    );

    // Todos conducen: nadie de otro modo pide plaza
    expect(metrics.otherMode?.passengerTrips).toBe(0);
    expect(metrics.otherMode?.addedVehicles).toBeGreaterThan(0);
  });
});
