import type { DailyDayEvidence } from '../../simulation/daily/daily-evidence.service';
import {
  MAX_DAILY_TIME_WINDOW_MIN,
  MAX_DELAY_THRESHOLD_MIN,
  MIN_DELAY_THRESHOLD_MIN,
} from '../../settings/settings.service';

// Reglas de las sugerencias del gemelo (supervisadas: un administrador las
// acepta o las descarta). Leen los últimos días de la simulación diaria, que
// es sintética: cada sugerencia lo dice en su evidencia
export const SUGGESTION_RULES = ['delay_threshold', 'time_window'] as const;
export type SuggestionRule = (typeof SUGGESTION_RULES)[number];

// Lo que cambia: un ajuste real de la plataforma o uno de la simulación
export type SuggestionTarget = 'platform' | 'simulation';

export interface SuggestionDraft {
  rule: SuggestionRule;
  target: SuggestionTarget;
  settingName: 'delayThresholdMin' | 'dailySimulationTimeWindowMin';
  currentValue: number;
  proposedValue: number;
  evidence: {
    days: string[];
    figures: Record<string, number>;
    text: string;
  };
}

// Los umbrales de las reglas, fijos (supuestos que se revisan con Javi)
// Pocos días o pocos casos no bastan para proponer nada
export const MIN_DAYS = 5;
export const MIN_CASES = 20;
// Umbral de aviso: si casi todos los avisados subieron igual, el aviso llega
// pronto; si muchos esperaron casi el umbral sin aviso, llega tarde
export const STAYED_SHARE_TO_RAISE = 0.6;
export const NEAR_SHARE_TO_LOWER = 0.2;
export const THRESHOLD_STEP_MIN = 2;
// Margen horario: si muchas solicitudes se quedan sin plaza por la hora
export const OUT_OF_WINDOW_SHARE = 0.3;
export const TIME_WINDOW_STEP_MIN = 10;

const SYNTHETIC = 'Sale de la simulación diaria (sintética).';

function sum(
  days: readonly DailyDayEvidence[],
  pick: (day: DailyDayEvidence) => number,
): number {
  return days.reduce((total, day) => total + pick(day), 0);
}

function pct(share: number): string {
  return `${Math.round(share * 100)} %`;
}

// Solo los días simulados con el umbral de ahora: los de antes no dicen nada
// del valor actual
export function delayThresholdDraft(
  days: readonly DailyDayEvidence[],
  thresholdMin: number,
): SuggestionDraft | null {
  const current = days.filter((day) => day.delayThresholdMin === thresholdMin);
  if (current.length < MIN_DAYS) return null;
  const alerts = sum(current, (day) => day.alerts);
  const stayed = alerts - sum(current, (day) => day.left);
  const delayed = sum(current, (day) => day.delayedPassengers);
  const near = sum(current, (day) => day.nearThresholdPassengers);
  const base = {
    rule: 'delay_threshold' as const,
    target: 'platform' as const,
    settingName: 'delayThresholdMin' as const,
    currentValue: thresholdMin,
  };
  const dates = current.map((day) => day.date);
  const figures = { alerts, stayed, delayed, near };
  if (alerts >= MIN_CASES && stayed / alerts >= STAYED_SHARE_TO_RAISE) {
    const proposedValue = Math.min(
      MAX_DELAY_THRESHOLD_MIN,
      thresholdMin + THRESHOLD_STEP_MIN,
    );
    if (proposedValue === thresholdMin) return null;
    return {
      ...base,
      proposedValue,
      evidence: {
        days: dates,
        figures,
        text: `En ${dates.length} días, el ${pct(stayed / alerts)} de los ${alerts} pasajeros avisados subió igual: el aviso llega pronto. ${SYNTHETIC}`,
      },
    };
  }
  if (delayed >= MIN_CASES && near / delayed >= NEAR_SHARE_TO_LOWER) {
    const proposedValue = Math.max(
      MIN_DELAY_THRESHOLD_MIN,
      thresholdMin - THRESHOLD_STEP_MIN,
    );
    if (proposedValue === thresholdMin) return null;
    return {
      ...base,
      proposedValue,
      evidence: {
        days: dates,
        figures,
        text: `En ${dates.length} días, el ${pct(near / delayed)} de los ${delayed} pasajeros con retraso esperó casi el umbral sin aviso: el aviso llega tarde. ${SYNTHETIC}`,
      },
    };
  }
  return null;
}

// Solo los días con el margen del día más reciente (el de ahora)
export function timeWindowDraft(
  days: readonly DailyDayEvidence[],
): SuggestionDraft | null {
  const window = days[0]?.timeWindowMin ?? null;
  if (window === null) return null;
  const current = days.filter((day) => day.timeWindowMin === window);
  if (current.length < MIN_DAYS) return null;
  const outOfWindow = sum(
    current,
    (day) => day.unmatchedByReason.out_of_window,
  );
  const unmatched = sum(
    current,
    (day) =>
      day.unmatchedByReason.no_seats +
      day.unmatchedByReason.out_of_window +
      day.unmatchedByReason.no_driver,
  );
  if (unmatched < MIN_CASES || outOfWindow / unmatched < OUT_OF_WINDOW_SHARE)
    return null;
  const proposedValue = Math.min(
    MAX_DAILY_TIME_WINDOW_MIN,
    window + TIME_WINDOW_STEP_MIN,
  );
  if (proposedValue === window) return null;
  return {
    rule: 'time_window',
    target: 'simulation',
    settingName: 'dailySimulationTimeWindowMin',
    currentValue: window,
    proposedValue,
    evidence: {
      days: current.map((day) => day.date),
      figures: { outOfWindow, unmatched },
      text: `En ${current.length} días, el ${pct(outOfWindow / unmatched)} de las ${unmatched} solicitudes sin plaza lo fue por la hora: ampliar el margen de la simulación. ${SYNTHETIC}`,
    },
  };
}

// Lo que proponen hoy las reglas (una como mucho por regla)
export function evaluateRules(
  days: readonly DailyDayEvidence[],
  settings: { delayThresholdMin: number },
): SuggestionDraft[] {
  return [
    delayThresholdDraft(days, settings.delayThresholdMin),
    timeWindowDraft(days),
  ].filter((draft): draft is SuggestionDraft => draft !== null);
}
