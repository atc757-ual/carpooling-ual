import { pairedTest } from './paired-test';
import { MIN_REQUESTS_COVERED_PCT } from './simulation-metrics';

// Lo que hace falta de cada réplica para comparar dos valores de un parámetro
export interface ReplicaOutcome {
  seed: number;
  vehicles: number;
  requestsCoveredPct: number;
}

// Por qué se acepta o no la propuesta
export type RewardReason =
  // Evita más vehículos (significativo) y cubre al menos el 70 %
  | 'better'
  // No evita más vehículos de forma significativa
  | 'not_significant'
  // Evitaría más, pero cubre menos del 70 % de las solicitudes
  | 'coverage_below_criterion'
  // Sin al menos dos réplicas con la misma semilla en las dos ejecuciones
  | 'not_enough_replicas';

export interface RewardVerdict {
  isAccepted: boolean;
  reason: RewardReason;
  // Réplicas emparejadas por semilla
  replicas: number;
  // Vehículos de menos por réplica con la propuesta (media; negativo si más)
  vehiclesSavedMean: number;
  // Solicitudes cubiertas con la propuesta (media, %)
  requestsCoveredPct: number;
}

// Filtro por recompensa (gemelo con supervisión humana): un valor propuesto
// de un parámetro (p. ej. el peso del desvío del matching) solo se recomienda
// si, con las mismas semillas que el valor actual, usa menos vehículos de
// forma significativa (t pareado unilateral, el mismo de la hipótesis) y
// cubre al menos el 70 % de las solicitudes. Es una recomendación: aplicarla
// es cambiar el parámetro en un PR. Pura
export function rewardVerdict(
  current: readonly ReplicaOutcome[],
  proposed: readonly ReplicaOutcome[],
): RewardVerdict {
  const currentBySeed = new Map(
    current.map((outcome) => [outcome.seed, outcome]),
  );
  const pairs = proposed.flatMap((outcome) => {
    const reference = currentBySeed.get(outcome.seed);
    return reference === undefined ? [] : [{ reference, outcome }];
  });
  const coveredPct =
    pairs.length === 0
      ? 0
      : pairs.reduce(
          (sum, { outcome }) => sum + outcome.requestsCoveredPct,
          0,
        ) / pairs.length;
  const test = pairedTest(
    pairs.map(
      ({ reference, outcome }) => reference.vehicles - outcome.vehicles,
    ),
  );
  const reason = reasonOf(pairs.length, test.rejectsNull, coveredPct);
  return {
    isAccepted: reason === 'better',
    reason,
    replicas: pairs.length,
    vehiclesSavedMean: test.meanDifference,
    requestsCoveredPct: Math.round(coveredPct * 10) / 10,
  };
}

function reasonOf(
  replicas: number,
  isSignificant: boolean,
  coveredPct: number,
): RewardReason {
  if (replicas < 2) {
    return 'not_enough_replicas';
  }
  if (!isSignificant) {
    return 'not_significant';
  }
  return coveredPct >= MIN_REQUESTS_COVERED_PCT
    ? 'better'
    : 'coverage_below_criterion';
}
