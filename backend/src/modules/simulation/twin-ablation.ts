import type { DelayExposure, DelayTally } from './engine/delays';
import {
  pairedTest,
  type PairedTest,
  SINGLE_COMPARISON_ALPHA,
} from './paired-test';
import type { MetricStat, ReplicaMetrics } from './simulation-metrics';

// HE2 (exploratoria, no cuenta para el criterio de éxito): ¿se recuperan mejor
// los pasajeros de un retraso con el gemelo digital que sin él? En cada
// réplica de S5 se simula el mismo día dos veces, con la misma población y los
// mismos retrasos (semillas emparejadas): con gemelo, el aviso llega antes de
// la recogida y quien deja el viaje busca otro con todo su margen; sin gemelo,
// espera en la recogida hasta el umbral y busca con ese margen de menos

// El umbral del aviso de retraso: el inicial de la plataforma (Ajustes →
// «Avisos del viaje», #478); se cambia con parameters.delayThresholdMin
export const DEFAULT_DELAY_THRESHOLD_MIN = 5;

// Una variante (con o sin gemelo) de una réplica
export interface TwinVariantMetrics {
  // Quienes dejan el viaje y encuentran otro, y quienes se quedan sin plaza
  relocated: number;
  stranded: number;
  // Recolocados de los que dejan el viaje, en % (100 si nadie lo deja)
  recoveryPct: number;
  // Minutos de espera en la recogida por pasajero afectado
  waitMinPerAffected: number;
}

export interface TwinAblationMetrics {
  // Pasajeros de viajes con un retraso por encima del umbral y los que dejan
  // el viaje (los mismos en las dos variantes: mismas extracciones del azar)
  affectedPassengers: number;
  leftPassengers: number;
  withTwin: TwinVariantMetrics;
  withoutTwin: TwinVariantMetrics;
}

interface VariantStats {
  relocated: MetricStat;
  stranded: MetricStat;
  recoveryPct: MetricStat;
  waitMinPerAffected: MetricStat;
}

export interface TwinAblationStats {
  affectedPassengers: MetricStat;
  leftPassengers: MetricStat;
  withTwin: VariantStats;
  withoutTwin: VariantStats;
  // El contraste de HE2, pareado por réplica: recuperación con gemelo menos
  // sin él (positiva = el gemelo recupera más). Una sola comparación, así que
  // con alfa = 0,05 (unilateral), no el de HE1 repartido entre cinco
  recoveryGain: PairedTest;
  // Secundaria, sin contraste propio: minutos de espera por afectado sin
  // gemelo menos con él (positiva = el gemelo ahorra espera)
  waitSaved: MetricStat;
}

// Lo que da un día simulado con retrasos: el recuento de avisos y
// recolocaciones y la espera de los afectados
export interface DelayedDay {
  tally: DelayTally;
  exposure: DelayExposure;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function variantOf({ tally, exposure }: DelayedDay): TwinVariantMetrics {
  return {
    relocated: tally.relocated,
    stranded: tally.stranded,
    recoveryPct:
      tally.left > 0 ? round((tally.relocated / tally.left) * 100) : 100,
    waitMinPerAffected:
      exposure.affected > 0 ? round(exposure.waitMin / exposure.affected) : 0,
  };
}

export function twinAblationOf(
  withTwin: DelayedDay,
  withoutTwin: DelayedDay,
): TwinAblationMetrics {
  return {
    affectedPassengers: withTwin.exposure.affected,
    leftPassengers: withTwin.tally.left,
    withTwin: variantOf(withTwin),
    withoutTwin: variantOf(withoutTwin),
  };
}

function describeVariant(
  variants: TwinVariantMetrics[],
  describe: (values: number[]) => MetricStat,
): VariantStats {
  return {
    relocated: describe(variants.map((variant) => variant.relocated)),
    stranded: describe(variants.map((variant) => variant.stranded)),
    recoveryPct: describe(variants.map((variant) => variant.recoveryPct)),
    waitMinPerAffected: describe(
      variants.map((variant) => variant.waitMinPerAffected),
    ),
  };
}

// El resumen entre réplicas, o null si no es S5 o alguna réplica es de antes
// de medirlo
export function describeTwinAblation(
  replicas: ReplicaMetrics[],
  describe: (values: number[]) => MetricStat,
): TwinAblationStats | null {
  const values = replicas.map((replica) => replica.twinAblation ?? null);
  if (values.length === 0 || values.includes(null)) {
    return null;
  }
  const known = values.filter((value) => value !== null);
  return {
    affectedPassengers: describe(
      known.map((value) => value.affectedPassengers),
    ),
    leftPassengers: describe(known.map((value) => value.leftPassengers)),
    withTwin: describeVariant(
      known.map((value) => value.withTwin),
      describe,
    ),
    withoutTwin: describeVariant(
      known.map((value) => value.withoutTwin),
      describe,
    ),
    recoveryGain: pairedTest(
      known.map(
        (value) => value.withTwin.recoveryPct - value.withoutTwin.recoveryPct,
      ),
      SINGLE_COMPARISON_ALPHA,
    ),
    waitSaved: describe(
      known.map(
        (value) =>
          value.withoutTwin.waitMinPerAffected -
          value.withTwin.waitMinPerAffected,
      ),
    ),
  };
}

// Sus columnas al final de cada fila del CSV
export const TWIN_ABLATION_COLUMNS: readonly string[] = [
  'affectedPassengers',
  'leftPassengers',
  'withTwin_relocated',
  'withTwin_stranded',
  'withTwin_recoveryPct',
  'withTwin_waitMinPerAffected',
  'withoutTwin_relocated',
  'withoutTwin_stranded',
  'withoutTwin_recoveryPct',
  'withoutTwin_waitMinPerAffected',
];

export function twinAblationCells(
  metrics: TwinAblationMetrics | null,
): string[] {
  if (metrics === null) {
    return TWIN_ABLATION_COLUMNS.map(() => '');
  }
  const { withTwin, withoutTwin } = metrics;
  return [
    metrics.affectedPassengers,
    metrics.leftPassengers,
    withTwin.relocated,
    withTwin.stranded,
    withTwin.recoveryPct,
    withTwin.waitMinPerAffected,
    withoutTwin.relocated,
    withoutTwin.stranded,
    withoutTwin.recoveryPct,
    withoutTwin.waitMinPerAffected,
  ].map(String);
}
