import type { MetricStat, ReplicaMetrics } from './simulation-metrics';

// Paso 2b del gemelo digital: lo que aportan los viajes reales de la copia
// del gemelo vivo (los publicados o confirmados de las 24 h siguientes) a los
// pasajeros simulados. Con 'replace' ocupan el lugar de conductores del
// generador; con 'add' se suman. Sin copia o sin viajes en ella, todo es 0

// Lo de una réplica, en los dos tramos (la ida y la vuelta)
export interface RealTripMetrics {
  // Viajes reales que se ofrecen y los que llevan a algún pasajero
  offeredTrips: number;
  usedTrips: number;
  // Tramos de pasajero que cubren y su parte de todos los tramos cubiertos
  coveredTrips: number;
  coveredSharePct: number;
}

export interface RealTripStats {
  offeredTrips: MetricStat;
  usedTrips: MetricStat;
  coveredTrips: MetricStat;
  coveredSharePct: MetricStat;
}

// La media de cada métrica entre réplicas, o null si alguna réplica es de
// antes de medirlo
export function describeRealTrips(
  replicas: ReplicaMetrics[],
  describe: (values: number[]) => MetricStat,
): RealTripStats | null {
  const values = replicas.map((replica) => replica.realTrips ?? null);
  if (values.length === 0 || values.includes(null)) {
    return null;
  }
  const known = values.filter((value) => value !== null);
  return {
    offeredTrips: describe(known.map((value) => value.offeredTrips)),
    usedTrips: describe(known.map((value) => value.usedTrips)),
    coveredTrips: describe(known.map((value) => value.coveredTrips)),
    coveredSharePct: describe(known.map((value) => value.coveredSharePct)),
  };
}

// Sus columnas al final de cada fila del CSV
export const REAL_TRIP_COLUMNS: readonly (keyof RealTripMetrics)[] = [
  'offeredTrips',
  'usedTrips',
  'coveredTrips',
  'coveredSharePct',
];
