import {
  MetricStat,
  SimulationResults,
  SimulationRun,
  SimulationRunStatus,
} from '../../../core/models/admin-simulation.model';

// Textos de la simulación del panel. Funciones puras para probarlas sin
// pantalla

export const MIN_VEHICLES_AVOIDED_PCT = 15;
export const MIN_REQUESTS_COVERED_PCT = 70;

const STATUS_LABELS: Record<SimulationRunStatus, string> = {
  queued: 'En cola',
  running: 'En curso',
  finished: 'Terminada',
  failed: 'Fallida',
  cancelled: 'Cancelada',
};

const DATE_TIME = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export interface Kpi {
  label: string;
  value: string;
  hint: string;
  interval: string;
}

export function formatNumber(value: number, digits = 1): string {
  return value.toLocaleString('es-ES', { maximumFractionDigits: digits });
}

export function formatDateTime(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}

export function runStatusLabel(status: SimulationRunStatus): string {
  return STATUS_LABELS[status];
}

export function isActive(run: Pick<SimulationRun, 'status'>): boolean {
  return run.status === 'queued' || run.status === 'running';
}

// «S1 frente a S0»; «S1 ajustado frente a S0» si se cambió algún supuesto
export function comparisonLabel(
  run: Pick<SimulationRun, 'scenario' | 'baselineScenario' | 'adjustments'>,
): string {
  const scenario = run.adjustments ? `${run.scenario} ajustado` : run.scenario;
  return `${scenario} frente a ${run.baselineScenario}`;
}

function interval(stat: MetricStat, unit = ''): string {
  return `IC 95 %: ${formatNumber(stat.ciLow)}–${formatNumber(stat.ciHigh)}${unit}`;
}

// Las tarjetas de los resultados (RF-18): el valor medio, el objetivo o la
// referencia de la base y el intervalo de confianza
export function resultKpis(results: SimulationResults, baselineCode: string): Kpi[] {
  const { summary } = results;
  const kpis: Kpi[] = [
    {
      label: 'Vehículos evitados',
      value: `${formatNumber(summary.vehiclesAvoidedPct.mean)} %`,
      hint: `Objetivo ≥ ${MIN_VEHICLES_AVOIDED_PCT} %`,
      interval: interval(summary.vehiclesAvoidedPct, ' %'),
    },
    {
      label: 'Solicitudes cubiertas',
      value: `${formatNumber(summary.requestsCoveredPct.mean)} %`,
      hint: `Objetivo ≥ ${MIN_REQUESTS_COVERED_PCT} %`,
      interval: interval(summary.requestsCoveredPct, ' %'),
    },
    {
      label: 'Ocupación media',
      value: formatNumber(summary.averageOccupancy.scenario.mean, 2),
      hint: `personas por coche (${baselineCode}: ${formatNumber(summary.averageOccupancy.baseline.mean, 2)})`,
      interval: interval(summary.averageOccupancy.scenario),
    },
    {
      label: 'Tiempo de matching (p95)',
      value: `${formatNumber(summary.matchingP95Ms.mean, 0)} ms`,
      hint: 'Objetivo < 2 000 ms',
      interval: interval(summary.matchingP95Ms, ' ms'),
    },
  ];
  if (summary.legs) {
    kpis.push(
      {
        label: 'Evitados a la ida',
        value: `${formatNumber(summary.legs.toCampusAvoidedPct.mean)} %`,
        hint: 'Llegadas al campus por la mañana',
        interval: interval(summary.legs.toCampusAvoidedPct, ' %'),
      },
      {
        label: 'Evitados a la vuelta',
        value: `${formatNumber(summary.legs.fromCampusAvoidedPct.mean)} %`,
        hint: 'Salidas del campus por la tarde',
        interval: interval(summary.legs.fromCampusAvoidedPct, ' %'),
      },
    );
  }
  if (summary.tripStates) {
    const { finished, expired, cancelled } = summary.tripStates;
    kpis.push({
      label: 'Viajes de los conductores',
      value: `${formatNumber(finished.mean, 0)} hechos`,
      hint: `${formatNumber(expired.mean, 0)} caducados sin pasajeros · ${formatNumber(cancelled.mean, 0)} cancelados`,
      interval: interval(finished),
    });
  }
  if (summary.recoveryPct) {
    kpis.push({
      label: 'Recuperación tras incidencias',
      value: `${formatNumber(summary.recoveryPct.mean)} %`,
      hint: 'Pasajeros afectados que encuentran otro viaje',
      interval: interval(summary.recoveryPct, ' %'),
    });
  }
  return [...kpis, ...realTripKpis(results), ...otherModeKpis(results)];
}

// Quienes iban en bus o de otra forma (accesibilidad): solo si el escenario
// los tiene en cuenta y alguno se ha apuntado
function otherModeKpis({ summary }: SimulationResults): Kpi[] {
  const otherMode = summary.otherMode;
  if (!otherMode || (otherMode.coveredTrips.mean === 0 && otherMode.addedVehicles.mean === 0)) {
    return [];
  }
  return [
    {
      label: 'Viajes ganados desde otros modos',
      value: `${formatNumber(otherMode.coveredTrips.mean, 0)} tramos`,
      hint: `De bus u otro modo a coche compartido: ${formatNumber(otherMode.coveredPct.mean)} % de los que piden plaza`,
      interval: interval(otherMode.coveredTrips),
    },
    ...minutesSavedKpi(otherMode.minutesSavedPerTrip ?? null),
    {
      label: 'Coches de más',
      value: formatNumber(otherMode.addedVehicles.mean, 0),
      hint: 'De quien iba en otro modo y conduce porque lleva a alguien',
      interval: interval(otherMode.addedVehicles),
    },
  ];
}

// Colaboración: lo que gana frente al bus de su núcleo quien consigue plaza
function minutesSavedKpi(minutes: MetricStat | null): Kpi[] {
  if (minutes === null) {
    return [];
  }
  return [
    {
      label: 'Minutos ganados frente al bus',
      value: `${formatNumber(minutes.mean)} min`,
      hint: 'Por tramo con plaza, frente al bus de su núcleo (horarios del Consorcio)',
      interval: interval(minutes),
    },
  ];
}

// Paso 2b del gemelo: lo que aportan los viajes reales de la copia del gemelo
// vivo. Solo si la réplica partió de una copia con viajes que ofrecer
function realTripKpis({ summary }: SimulationResults): Kpi[] {
  const realTrips = summary.realTrips;
  if (!realTrips || realTrips.offeredTrips.mean === 0) {
    return [];
  }
  return [
    {
      label: 'Cubiertos por viajes reales',
      value: `${formatNumber(realTrips.coveredTrips.mean, 0)} tramos`,
      hint: `${formatNumber(realTrips.coveredSharePct.mean)} % de los cubiertos · ${formatNumber(realTrips.usedTrips.mean, 0)} de ${formatNumber(realTrips.offeredTrips.mean, 0)} viajes de la plataforma con pasajeros`,
      interval: interval(realTrips.coveredTrips),
    },
  ];
}
