import {
  DailyDayStatus,
  DailyDayType,
  DailyFactor,
  DailySimulationDay,
  DailySimulationTrip,
  DailyTripOutcome,
} from '../../../../core/models/admin-daily-simulation.model';

export const DAY_TYPE_LABELS: Record<DailyDayType, string> = {
  teaching: 'Docencia',
  exams: 'Exámenes',
  non_teaching: 'No lectivo',
  holiday: 'Festivo',
  weekend: 'Fin de semana',
};

export const STATUS_LABELS: Record<DailyDayStatus, string> = {
  running: 'En curso',
  ok: 'Hecho',
  no_weather: 'Sin tiempo',
  empty: 'Vacío',
  failed: 'Falló',
};

export const OUTCOME_LABELS: Record<DailyTripOutcome, string> = {
  full: 'Lleno',
  partial: 'Con plazas libres',
  empty: 'Sin pasajeros',
  cancelled: 'Cancelado',
};

export const LEG_LABELS: Record<DailySimulationTrip['leg'], string> = {
  'to-campus': 'Ida',
  'from-campus': 'Vuelta',
};

const SHORT_DATE = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'UTC',
});
const LONG_DATE = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const NUMBER = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

function atNoon(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

// 2026-12-09 → «09/12»
export function shortDate(date: string): string {
  return SHORT_DATE.format(atNoon(date));
}

// 2026-12-09 → «miércoles, 9 de diciembre de 2026»
export function longDate(date: string): string {
  return LONG_DATE.format(atNoon(date));
}

export function formatNumber(value: number): string {
  return NUMBER.format(value);
}

export function formatPct(value: number): string {
  return `${NUMBER.format(value)} %`;
}

// Minutos desde las 0:00 → «08:05»
export function clockTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// El tipo de día, con el motivo del festivo si lo hay
export function dayTypeLabel(day: Pick<DailySimulationDay, 'dayType' | 'note'>): string {
  const label = DAY_TYPE_LABELS[day.dayType];
  return day.note ? `${label} (${day.note})` : label;
}

export function weatherLabel(day: Pick<DailySimulationDay, 'weather' | 'summary'>): string {
  if (day.weather === null) {
    return day.summary === null ? '—' : 'Sin dato';
  }
  const rain = formatNumber(day.weather.precipitationMm);
  return day.weather.isRainy ? `Lluvia, ${rain} mm` : `Seco, ${rain} mm`;
}

export function factorOrigin(factor: DailyFactor): string {
  return factor.isAssumption ? 'Supuesto' : 'Fuente';
}

// El reparto de las solicitudes sin plaza por motivo, en %
export function unmatchedShares(
  day: Pick<DailySimulationDay, 'unmatchedByReason'>,
): { label: string; pct: number }[] {
  const counts = day.unmatchedByReason;
  if (counts === null) return [];
  const total = counts.no_seats + counts.out_of_window + counts.no_driver;
  if (total === 0) return [];
  const pct = (count: number): number => Math.round((count / total) * 100);
  return [
    { label: 'no había plazas', pct: pct(counts.no_seats) },
    { label: 'fuera de margen', pct: pct(counts.out_of_window) },
    { label: 'sin conductor', pct: pct(counts.no_driver) },
  ];
}
