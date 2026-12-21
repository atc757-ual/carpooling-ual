// Contraste de la hipótesis experimental (sección 11 de la memoria): ¿reduce
// el escenario los vehículos frente a la base? Cada réplica compara el
// escenario y la base con la misma población (semillas emparejadas), así que
// se trabaja con la diferencia de cada réplica: vehículos de la base menos
// vehículos del escenario (positiva = el escenario usa menos coches).
//
// - HE0: no hay diferencia. HE1: el escenario usa menos vehículos (contraste
//   unilateral, porque HE1 tiene dirección).
// - Bonferroni: hay cinco comparaciones (S1-S5 frente a S0), así que cada una
//   se hace con alfa = 0,05 / 5 = 0,01. S6 (el intervalo de la app) es
//   exploratorio: no entra en la familia ni en el criterio de éxito.
// - t pareado: se rechaza HE0 si la cota inferior del intervalo unilateral al
//   99 % de la diferencia media queda por encima de cero.
// - Wilcoxon de rangos con signo: comprobación sin suponer normalidad, con la
//   aproximación normal (solo con 10 o más diferencias distintas de cero).

const COMPARISONS = 5;
const FAMILY_ALPHA = 0.05;
export const ALPHA = FAMILY_ALPHA / COMPARISONS;
const MIN_WILCOXON_PAIRS = 10;

// Valor crítico de la t de Student, una cola, alfa = 0,01, para 1-30 grados
// de libertad; a partir de ahí, la normal
const T_CRITICAL_ONE_SIDED_99 = [
  31.821, 6.965, 4.541, 3.747, 3.365, 3.143, 2.998, 2.896, 2.821, 2.764, 2.718,
  2.681, 2.65, 2.624, 2.602, 2.583, 2.567, 2.552, 2.539, 2.528, 2.518, 2.508,
  2.5, 2.492, 2.485, 2.479, 2.473, 2.467, 2.462, 2.457,
];
const Z_CRITICAL_ONE_SIDED_99 = 2.326;

// Lo mismo con alfa = 0,05, para una comparación sola (HE2, exploratoria)
const T_CRITICAL_ONE_SIDED_95 = [
  6.314, 2.92, 2.353, 2.132, 2.015, 1.943, 1.895, 1.86, 1.833, 1.812, 1.796,
  1.782, 1.771, 1.761, 1.753, 1.746, 1.74, 1.734, 1.729, 1.725, 1.721, 1.717,
  1.714, 1.711, 1.708, 1.706, 1.703, 1.701, 1.699, 1.697,
];
const Z_CRITICAL_ONE_SIDED_95 = 1.645;

// Un nivel de significación con sus valores críticos: van juntos para no
// contrastar con un alfa y anunciar otro
interface SignificanceLevel {
  alpha: number;
  t: readonly number[];
  z: number;
}

const CORRECTED_COMPARISON: SignificanceLevel = {
  alpha: ALPHA,
  t: T_CRITICAL_ONE_SIDED_99,
  z: Z_CRITICAL_ONE_SIDED_99,
};

export const SINGLE_COMPARISON: SignificanceLevel = {
  alpha: FAMILY_ALPHA,
  t: T_CRITICAL_ONE_SIDED_95,
  z: Z_CRITICAL_ONE_SIDED_95,
};

interface WilcoxonResult {
  // Pares con diferencia distinta de cero (los que cuentan)
  pairs: number;
  z: number;
  rejectsNull: boolean;
}

export interface PairedTest {
  alpha: number;
  replicas: number;
  // Vehículos evitados por réplica: media, desviación y cota inferior del
  // intervalo unilateral al (1 - alfa)
  meanDifference: number;
  sdDifference: number;
  lowerBound: number;
  // null si todas las diferencias son iguales (sin dispersión)
  tStatistic: number | null;
  rejectsNull: boolean;
  // null con menos de MIN_WILCOXON_PAIRS diferencias distintas de cero
  wilcoxon: WilcoxonResult | null;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function criticalT(
  degreesOfFreedom: number,
  { t, z }: SignificanceLevel,
): number {
  return t[degreesOfFreedom - 1] ?? z;
}

// Rangos de los valores absolutos, con la media de los rangos en los empates
function averageRanks(values: readonly number[]): number[] {
  const order = values
    .map((value, index) => ({ value, index }))
    .sort((left, right) => left.value - right.value);
  const ranks = new Array<number>(values.length);
  let start = 0;
  while (start < order.length) {
    let end = start;
    while (
      end + 1 < order.length &&
      order[end + 1].value === order[start].value
    ) {
      end += 1;
    }
    const rank = (start + end) / 2 + 1;
    for (let k = start; k <= end; k += 1) {
      ranks[order[k].index] = rank;
    }
    start = end + 1;
  }
  return ranks;
}

// Corrección de la varianza por empates: suma de (t^3 - t) de cada grupo
function tieCorrection(values: readonly number[]): number {
  const counts = new Map<number, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  let sum = 0;
  for (const count of counts.values()) {
    sum += count ** 3 - count;
  }
  return sum;
}

export function wilcoxonSignedRank(
  differences: readonly number[],
  zCritical = Z_CRITICAL_ONE_SIDED_99,
): WilcoxonResult | null {
  const nonZero = differences.filter((difference) => difference !== 0);
  const n = nonZero.length;
  if (n < MIN_WILCOXON_PAIRS) {
    return null;
  }
  const magnitudes = nonZero.map(Math.abs);
  const ranks = averageRanks(magnitudes);
  const positiveSum = ranks.reduce(
    (sum, rank, index) => (nonZero[index] > 0 ? sum + rank : sum),
    0,
  );
  const expected = (n * (n + 1)) / 4;
  const variance =
    (n * (n + 1) * (2 * n + 1)) / 24 - tieCorrection(magnitudes) / 48;
  // Corrección de continuidad hacia la media
  const z =
    variance > 0 ? (positiveSum - expected - 0.5) / Math.sqrt(variance) : 0;
  return {
    pairs: n,
    z: round(z),
    rejectsNull: z > zCritical,
  };
}

// t pareado unilateral sobre las diferencias (base - escenario)
// level: el de HE1 (Bonferroni) salvo que se indique SINGLE_COMPARISON
export function pairedTest(
  differences: readonly number[],
  level: SignificanceLevel = CORRECTED_COMPARISON,
): PairedTest {
  const n = differences.length;
  const mean = n > 0 ? differences.reduce((sum, d) => sum + d, 0) / n : 0;
  const variance =
    n > 1
      ? differences.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (n - 1)
      : 0;
  const sd = Math.sqrt(variance);
  const standardError = n > 0 ? sd / Math.sqrt(n) : 0;
  const lowerBound =
    n > 1 ? mean - criticalT(n - 1, level) * standardError : mean;
  return {
    alpha: level.alpha,
    replicas: n,
    meanDifference: round(mean),
    sdDifference: round(sd),
    lowerBound: round(lowerBound),
    tStatistic: standardError > 0 ? round(mean / standardError) : null,
    // Con una sola réplica no hay contraste posible
    rejectsNull: n > 1 && lowerBound > 0,
    wilcoxon: wilcoxonSignedRank(differences, level.z),
  };
}
