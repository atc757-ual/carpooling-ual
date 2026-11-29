import { CalibrationReport, DayCalibration } from '../../../core/models/calibration.model';

// Lo que dicen los 30 días del informe de calibración, en conjunto
export interface CalibrationSummary {
  pickups: number;
  // Media de los retrasos de todas las recogidas (ponderada por recogidas)
  avgDelayMin: number | null;
  // De los avisos de retraso, qué parte acertó (0-1); null sin avisos
  noticePrecision: number | null;
  // Lo mismo, para enseñarlo («82 %» o «—»)
  noticePrecisionLabel: string;
  missed: number;
  hasSynthetic: boolean;
  // El umbral con el que avisa el gemelo (y con el que se mide)
  thresholdMin: number;
  // Qué haría con el umbral, en una frase
  suggestion: string;
}

// Por encima de esto, demasiadas falsas alarmas o retrasos sin avisar
const MAX_FALSE_ALARM_SHARE = 0.5;

export function summarizeCalibration({
  days,
  thresholdMin,
}: CalibrationReport): CalibrationSummary {
  const measured = days.filter(({ pickups }) => pickups > 0);
  const pickups = sum(measured, ({ pickups }) => pickups);
  const delayTotal = sum(measured, ({ pickups, avgDelayMin }) => pickups * (avgDelayMin ?? 0));
  const hits = sum(days, ({ notices }) => notices.hits);
  const falseAlarms = sum(days, ({ notices }) => notices.falseAlarms);
  const missed = sum(days, ({ notices }) => notices.missed);
  const notices = hits + falseAlarms;
  const noticePrecision = notices === 0 ? null : hits / notices;
  return {
    pickups,
    avgDelayMin: pickups === 0 ? null : Math.round((delayTotal / pickups) * 10) / 10,
    noticePrecision,
    noticePrecisionLabel: noticePrecision === null ? '—' : Math.round(noticePrecision * 100) + ' %',
    missed,
    hasSynthetic: days.some(({ isSynthetic }) => isSynthetic),
    thresholdMin,
    suggestion: suggestThreshold({ hits, falseAlarms, missed, thresholdMin }),
  };
}

function suggestThreshold({
  hits,
  falseAlarms,
  missed,
  thresholdMin,
}: {
  hits: number;
  falseAlarms: number;
  missed: number;
  thresholdMin: number;
}): string {
  if (hits + falseAlarms + missed === 0) {
    return 'Aún no hay avisos ni retrasos que comparar.';
  }
  if (falseAlarms > MAX_FALSE_ALARM_SHARE * (hits + falseAlarms)) {
    return `Más de la mitad de los avisos fueron falsas alarmas: prueba a subir el umbral de ${thresholdMin} min.`;
  }
  if (missed > hits) {
    return `Hubo más retrasos sin avisar que avisos acertados: prueba a bajar el umbral de ${thresholdMin} min.`;
  }
  return `Los avisos aciertan casi siempre: el umbral de ${thresholdMin} min parece razonable.`;
}

function sum(days: readonly DayCalibration[], valueOf: (day: DayCalibration) => number): number {
  return days.reduce((total, day) => total + valueOf(day), 0);
}
