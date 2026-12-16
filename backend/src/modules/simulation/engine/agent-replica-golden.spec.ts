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
// personas que S0 con la misma semilla. Todos, el 15/12/2026: ocupación de
// 1,2, rodeo de 1,38 y la vuelta según cómo se fue (return-leg.ts).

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

// Solo la huella de todas las cifras, salvo el tiempo medido del matching,
// que depende de la máquina. Desde el 15/12/2026 las cifras no se escriben
// aquí: se parecen a las de la evaluación y el autor no debe conocerlas antes
// de lanzar las ejecuciones definitivas (docs/supuestos-simulacion.md). Para
// ver qué cambió, se imprimen las métricas en local
const GOLDEN: {
  scenario: ScenarioConfig;
  fingerprint: string;
  ablationFingerprint?: string;
}[] = [
  {
    scenario: S0,
    fingerprint: 'fbe760cc6be208a9',
  },
  {
    scenario: scenarioOf('S1'),
    fingerprint: '9c7d5f55a47fd887',
  },
  {
    scenario: scenarioOf('S2', { users: 3000 }),
    fingerprint: '3a7406e51e47d594',
  },
  {
    scenario: scenarioOf('S3', {
      timeWindowMin: 30,
      parameters: { timeWindowRangeMin: [5, 60] },
    }),
    fingerprint: '1bc6c2fc9e5e94e4',
  },
  {
    scenario: scenarioOf('S4', {
      parameters: { vehicleCapacities: [2, 3, 4, 6] },
    }),
    fingerprint: 'aa31aa0421b22f18',
  },
  {
    scenario: scenarioOf('S5', { parameters: { cancellationRate: 0.1 } }),
    fingerprint: 'ff6de043ccd5c2c1',
    // HE2 con la misma regla en las dos variantes (16/12/2026)
    ablationFingerprint: '35c0664592c1b1e7',
  },
];

function fingerprintOf(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(value))
    .digest('hex')
    .slice(0, 16);
}

describe('agentReplica (reference result of S0–S5)', () => {
  it.each(GOLDEN)(
    'keeps the fingerprint of $scenario.code',
    ({ scenario, fingerprint, ablationFingerprint }) => {
      // HE2 (la ablación del gemelo, solo en S5) lleva su propia huella: sus
      // días con retrasos no cambian las cifras de HE1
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
      expect(fingerprintOf(metrics)).toBe(fingerprint);
      if (twinAblation !== null) {
        expect(fingerprintOf(twinAblation)).toBe(ablationFingerprint);
      }
    },
  );
});
