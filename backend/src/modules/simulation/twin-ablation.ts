import type { DelayExposure, DelayTally } from './engine/delays';
import { pairedTest, type PairedTest, SINGLE_COMPARISON } from './paired-test';
import type { MetricStat, ReplicaMetrics } from './simulation-metrics';

// HE2 (exploratoria, no cuenta para el criterio de éxito): ¿se recuperan mejor
// los pasajeros de un retraso con el gemelo digital que sin él? En cada
// réplica de S5 se simula el mismo día dos veces, con la misma población y los
// mismos retrasos (semillas emparejadas). La regla es la misma en las dos
// variantes: quien busca otro viaje lo hace sin soltar el suyo y solo lo deja
// si lo encuentra. Solo cambia cuándo se entera: con gemelo, con el aviso,
// antes de la recogida; sin gemelo, tras esperar el umbral en ella, cuando han
// salido más viajes

// El umbral del aviso de retraso: el inicial de la plataforma (Ajustes →
// «Avisos del viaje», #478); se cambia con parameters.delayThresholdMin
export const DEFAULT_DELAY_THRESHOLD_MIN = 5;

// Una variante (con o sin gemelo) de una réplica
export interface TwinVariantMetrics {
  // Quienes encuentran otro viaje (y dejan el suyo)
  relocated: number;
  // Los que lo encuentran de los que lo buscan, en % (100 si nadie busca)
  recoveryPct: number;
  // Minutos de espera en la recogida por pasajero afectado
  waitMinPerAffected: number;
  // Minutos que llega tarde por pasajero afectado respecto a su viaje
  // original: a la ida, al campus; a la vuelta, la salida del campus
  arrivalDelayMinPerAffected: number;
}

export interface TwinAblationMetrics {
  // Pasajeros de viajes con un retraso por encima del umbral y los que buscan
  // otro viaje (los mismos en las dos variantes: mismas extracciones del azar)
  affectedPassengers: number;
  searchedPassengers: number;
  withTwin: TwinVariantMetrics;
  withoutTwin: TwinVariantMetrics;
}

interface VariantStats {
  relocated: MetricStat;
  recoveryPct: MetricStat;
  waitMinPerAffected: MetricStat;
  arrivalDelayMinPerAffected: MetricStat;
}

export interface TwinAblationStats {
  affectedPassengers: MetricStat;
  searchedPassengers: MetricStat;
  withTwin: VariantStats;
  withoutTwin: VariantStats;
  // El contraste de HE2, pareado por réplica: recuperación con gemelo menos
  // sin él (positiva = el gemelo recupera más). Una sola comparación, así que
  // con alfa = 0,05 (unilateral), no el de HE1 repartido entre cinco
  recoveryGain: PairedTest;
  // Secundaria, sin contraste propio: minutos de espera por afectado sin
  // gemelo menos con él (positiva = el gemelo ahorra espera)
  waitSaved: MetricStat;
  // Secundaria, sin contraste propio: minutos de retraso al llegar por
  // afectado sin gemelo menos con él (positiva = el gemelo llega antes)
  arrivalDelaySaved: MetricStat;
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

function perAffected(minutes: number, { affected }: DelayExposure): number {
  return affected > 0 ? round(minutes / affected) : 0;
}

function variantOf({ tally, exposure }: DelayedDay): TwinVariantMetrics {
  return {
    relocated: tally.relocated,
    recoveryPct:
      tally.searched > 0
        ? round((tally.relocated / tally.searched) * 100)
        : 100,
    waitMinPerAffected: perAffected(exposure.waitMin, exposure),
    arrivalDelayMinPerAffected: perAffected(exposure.arrivalDelayMin, exposure),
  };
}

export function twinAblationOf(
  withTwin: DelayedDay,
  withoutTwin: DelayedDay,
): TwinAblationMetrics {
  return {
    affectedPassengers: withTwin.exposure.affected,
    searchedPassengers: withTwin.tally.searched,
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
    recoveryPct: describe(variants.map((variant) => variant.recoveryPct)),
    waitMinPerAffected: describe(
      variants.map((variant) => variant.waitMinPerAffected),
    ),
    arrivalDelayMinPerAffected: describe(
      variants.map((variant) => variant.arrivalDelayMinPerAffected),
    ),
  };
}

// Las réplicas de antes del 16/12/2026 (soltaban la plaza antes de buscar)
// no tienen searchedPassengers: no se mezclan con las de la regla actual
function isCurrentAblation(
  value: TwinAblationMetrics | null | undefined,
): value is TwinAblationMetrics {
  return value !== null && value !== undefined && 'searchedPassengers' in value;
}

// El resumen entre réplicas, o null si no es S5 o alguna réplica es de antes
// de medirlo con la regla actual
export function describeTwinAblation(
  replicas: ReplicaMetrics[],
  describe: (values: number[]) => MetricStat,
): TwinAblationStats | null {
  const values = replicas.map((replica) => replica.twinAblation);
  if (values.length === 0 || !values.every(isCurrentAblation)) {
    return null;
  }
  const known = values;
  return {
    affectedPassengers: describe(
      known.map((value) => value.affectedPassengers),
    ),
    searchedPassengers: describe(
      known.map((value) => value.searchedPassengers),
    ),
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
      SINGLE_COMPARISON,
    ),
    waitSaved: describe(
      known.map(
        (value) =>
          value.withoutTwin.waitMinPerAffected -
          value.withTwin.waitMinPerAffected,
      ),
    ),
    arrivalDelaySaved: describe(
      known.map(
        (value) =>
          value.withoutTwin.arrivalDelayMinPerAffected -
          value.withTwin.arrivalDelayMinPerAffected,
      ),
    ),
  };
}

// Sus columnas al final de cada fila del CSV
export const TWIN_ABLATION_COLUMNS: readonly string[] = [
  'affectedPassengers',
  'searchedPassengers',
  'withTwin_relocated',
  'withTwin_recoveryPct',
  'withTwin_waitMinPerAffected',
  'withTwin_arrivalDelayMinPerAffected',
  'withoutTwin_relocated',
  'withoutTwin_recoveryPct',
  'withoutTwin_waitMinPerAffected',
  'withoutTwin_arrivalDelayMinPerAffected',
];

export function twinAblationCells(
  metrics: TwinAblationMetrics | null,
): string[] {
  if (!isCurrentAblation(metrics)) {
    return TWIN_ABLATION_COLUMNS.map(() => '');
  }
  const { withTwin, withoutTwin } = metrics;
  return [
    metrics.affectedPassengers,
    metrics.searchedPassengers,
    withTwin.relocated,
    withTwin.recoveryPct,
    withTwin.waitMinPerAffected,
    withTwin.arrivalDelayMinPerAffected,
    withoutTwin.relocated,
    withoutTwin.recoveryPct,
    withoutTwin.waitMinPerAffected,
    withoutTwin.arrivalDelayMinPerAffected,
  ].map(String);
}
