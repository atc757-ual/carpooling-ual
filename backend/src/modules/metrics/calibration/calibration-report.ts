import type { PickupOutcome } from '../../requests/request-stats.service';

const MINUTE_MS = 60_000;

// Cómo acertaron los avisos de retraso del gemelo (trip_delayed) ese día
interface DelayNoticeAccuracy {
  // Avisó y el conductor llegó tarde de verdad (o el pasajero dejó el viaje)
  hits: number;
  // Avisó, pero el pasajero subió a su hora
  falseAlarms: number;
  // No avisó y el pasajero subió tarde
  missed: number;
}

// El informe de un día: lo que el gemelo predijo frente a lo que pasó. Con
// datos reales o, si se activa y no hay recogidas, sintéticos (marcados)
export interface DayCalibration {
  day: string;
  isSynthetic: boolean;
  // Recogidas en las que el pasajero subió (con su hora real)
  pickups: number;
  // Minutos entre la hora de recogida prevista y la de subida (negativo si
  // antes): la media y los percentiles 50 y 90; null sin recogidas
  avgDelayMin: number | null;
  p50DelayMin: number | null;
  p90DelayMin: number | null;
  notices: DelayNoticeAccuracy;
}

// Calibración del gemelo (demostración de su ciclo de mejora): compara la
// hora prevista de cada recogida con la real y los avisos de retraso con lo
// que pasó. Pura
export function buildDayCalibration(
  day: string,
  {
    outcomes,
    notified,
    thresholdMin,
  }: {
    outcomes: readonly PickupOutcome[];
    notified: ReadonlySet<string>;
    thresholdMin: number;
  },
): DayCalibration {
  const notices: DelayNoticeAccuracy = { hits: 0, falseAlarms: 0, missed: 0 };
  const delays: number[] = [];
  for (const outcome of outcomes) {
    const wasNotified = notified.has(outcome.requestId);
    if (outcome.boardedAt === null) {
      // Dejó el viaje por el retraso: solo hay aviso (si no, no podría)
      notices.hits += wasNotified ? 1 : 0;
      continue;
    }
    const delayMin =
      (outcome.boardedAt.getTime() - outcome.pickupAt.getTime()) / MINUTE_MS;
    delays.push(delayMin);
    const wasLate = delayMin > thresholdMin;
    if (wasNotified) {
      notices[wasLate ? 'hits' : 'falseAlarms'] += 1;
    } else if (wasLate) {
      notices.missed += 1;
    }
  }
  const sorted = [...delays].sort((a, b) => a - b);
  return {
    day,
    isSynthetic: false,
    pickups: delays.length,
    avgDelayMin: round(average(sorted)),
    p50DelayMin: round(percentile(sorted, 0.5)),
    p90DelayMin: round(percentile(sorted, 0.9)),
    notices,
  };
}

// Un día sintético, siempre el mismo para la misma fecha (semilla): entre 15 y
// 60 recogidas, la mayoría casi a su hora y una de cada cuatro con retraso, y
// avisos que aciertan el 80 % de los retrasos y saltan en el 8 % de las
// puntuales. Pasa por el mismo cálculo que los datos reales
export function syntheticDayCalibration(
  day: string,
  thresholdMin: number,
): DayCalibration {
  const random = seededRandom(day);
  const pickupAt = new Date(`${day}T07:00:00Z`);
  const outcomes: PickupOutcome[] = [];
  const notified = new Set<string>();
  const count = 15 + Math.floor(random() * 46);
  for (let index = 0; index < count; index += 1) {
    const isLate = random() < 0.25;
    const delayMin = isLate
      ? thresholdMin + 1 + random() * 12
      : -2 + random() * (thresholdMin + 1);
    const requestId = `${day}-${index}`;
    outcomes.push({
      requestId,
      pickupAt,
      boardedAt: new Date(pickupAt.getTime() + delayMin * MINUTE_MS),
      hasLeftForDelay: false,
    });
    if (random() < (isLate ? 0.8 : 0.08)) {
      notified.add(requestId);
    }
  }
  return {
    ...buildDayCalibration(day, { outcomes, notified, thresholdMin }),
    isSynthetic: true,
  };
}

function average(values: readonly number[]): number | null {
  return values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

// Percentil por rango más cercano, sobre los valores ya ordenados
function percentile(sorted: readonly number[], share: number): number | null {
  if (sorted.length === 0) {
    return null;
  }
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)];
}

function round(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

// Generador pseudoaleatorio con semilla (mulberry32): el mismo texto da
// siempre la misma secuencia
function seededRandom(seedText: string): () => number {
  let seed = [...seedText].reduce(
    (hash, char) => Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619),
    2166136261,
  );
  return () => {
    // Suma con vuelta en 32 bits (las operaciones de bits solo miran esos 32)
    seed = Math.trunc((seed + 0x6d2b79f5) % 4294967296);
    let mixed = Math.imul(seed ^ (seed >>> 15), seed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
