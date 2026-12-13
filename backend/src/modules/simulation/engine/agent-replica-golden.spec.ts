import { createHash } from 'node:crypto';
import type { ScenarioConfig } from '../scenario-config';
import { agentReplica } from './agent-replica';

// Resultado de referencia de las réplicas de S0–S5, fijado el 09/12/2026 con
// el motor anterior a la simulación diaria. Los escenarios son los de la base
// de datos (reparto modal de la UAL, migración CalibrateReferenceScenarios)
// con menos personas para que el test vaya rápido. Si este test falla, un
// cambio ha movido las cifras de las réplicas: las 30 réplicas de S0–S5 ya no
// serían comparables con las anteriores. Solo se actualiza a propósito, con
// el motivo en el PR. S3 y S4, actualizados el 13/12/2026: tienen ya las mismas
// personas que S0 con la misma semilla.

const MODAL_SPLIT = {
  other: 0.0422,
  own_car: 0.3635,
  public_transport: 0.5943,
};
const SEED = 20261209;

function scenarioOf(
  code: string,
  overrides: Partial<ScenarioConfig> = {},
): ScenarioConfig {
  return {
    code,
    name: code,
    users: 2000,
    adoptionRate: 0.3,
    modalSplit: MODAL_SPLIT,
    timeWindowMin: 15,
    parameters: {},
    ...overrides,
  };
}

const S0 = scenarioOf('S0', { adoptionRate: 0 });

// Las cifras que se leen; la huella cubre el resto (franjas, viajes reales y
// otros modos), todo salvo el tiempo medido del matching, que depende de la
// máquina
const GOLDEN = [
  {
    scenario: S0,
    figures: {
      vehiclesUsed: 2571,
      baselineVehiclesUsed: 2571,
      vehiclesAvoidedPct: 0,
      requestsCoveredPct: 0,
      averageOccupancy: 1.51,
      recoveryPct: null,
      trips: { finished: 0, expired: 0, cancelled: 0 },
    },
    fingerprint: 'dc271880bb991a1c',
  },
  {
    scenario: scenarioOf('S1'),
    figures: {
      vehiclesUsed: 2334,
      baselineVehiclesUsed: 2571,
      vehiclesAvoidedPct: 9.23,
      requestsCoveredPct: 63.14,
      averageOccupancy: 1.66,
      recoveryPct: null,
      trips: { finished: 287, expired: 189, cancelled: 0 },
    },
    fingerprint: '5ee2310eafe956b5',
  },
  {
    scenario: scenarioOf('S2', { users: 3000 }),
    figures: {
      vehiclesUsed: 2692,
      baselineVehiclesUsed: 2941,
      vehiclesAvoidedPct: 8.48,
      requestsCoveredPct: 63.26,
      averageOccupancy: 1.71,
      recoveryPct: null,
      trips: { finished: 351, expired: 207, cancelled: 0 },
    },
    fingerprint: '43b4b060e8ddaac1',
  },
  {
    scenario: scenarioOf('S3', {
      timeWindowMin: 30,
      parameters: { timeWindowRangeMin: [5, 60] },
    }),
    figures: {
      vehiclesUsed: 2315,
      baselineVehiclesUsed: 2571,
      vehiclesAvoidedPct: 9.95,
      requestsCoveredPct: 70.87,
      averageOccupancy: 1.67,
      recoveryPct: null,
      trips: { finished: 325, expired: 151, cancelled: 0 },
    },
    fingerprint: 'ebc922b628c78a5b',
  },
  {
    scenario: scenarioOf('S4', {
      parameters: { vehicleCapacities: [2, 3, 4, 6] },
    }),
    figures: {
      vehiclesUsed: 2356,
      baselineVehiclesUsed: 2571,
      vehiclesAvoidedPct: 8.37,
      requestsCoveredPct: 59.21,
      averageOccupancy: 1.64,
      recoveryPct: null,
      trips: { finished: 294, expired: 182, cancelled: 0 },
    },
    fingerprint: 'b996afee0013504c',
  },
  {
    scenario: scenarioOf('S5', { parameters: { cancellationRate: 0.1 } }),
    figures: {
      vehiclesUsed: 2334,
      baselineVehiclesUsed: 2571,
      vehiclesAvoidedPct: 9.25,
      requestsCoveredPct: 61.79,
      averageOccupancy: 1.66,
      recoveryPct: 72.22,
      trips: { finished: 269, expired: 165, cancelled: 42 },
    },
    fingerprint: '123e54e41d43104e',
  },
];

describe('agentReplica (reference result of S0–S5)', () => {
  it.each(GOLDEN)(
    'keeps the figures of $scenario.code',
    ({ scenario, figures, fingerprint }) => {
      // HE2 va aparte: sus días con retrasos no cambian las cifras de HE1
      const { matchingP95Ms, twinAblation, ...metrics } = agentReplica(
        {
          runId: 'golden',
          replicas: 1,
          seed: SEED,
          // La misma población que el escenario (toScenarioPair)
          baseline: { ...S0, users: scenario.users },
          scenario,
        },
        0,
      );

      expect(matchingP95Ms).toBeGreaterThanOrEqual(0);
      expect(twinAblation === null).toBe(scenario.code !== 'S5');
      expect(metrics).toMatchObject(figures);
      expect(
        createHash('sha256')
          .update(JSON.stringify(metrics))
          .digest('hex')
          .slice(0, 16),
      ).toBe(fingerprint);
    },
  );
});
