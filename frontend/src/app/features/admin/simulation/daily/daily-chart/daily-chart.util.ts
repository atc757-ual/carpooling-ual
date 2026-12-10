import { DailySimulationDay } from '../../../../../core/models/admin-daily-simulation.model';

// Objetivos del criterio de éxito (capítulo 11): vehículos evitados y
// solicitudes cubiertas
export const AVOIDED_TARGET_PCT = 15;
export const COVERED_TARGET_PCT = 70;

export interface DailyChart {
  // Las líneas, en tramos: un día sin simular corta la línea (no es un cero)
  avoided: string[];
  covered: string[];
  // Un punto por día en los vehículos evitados: así se distinguen sin color
  avoidedDots: { x: number; y: number }[];
  // Una marca por día: dónde va, si se simuló y si llovió
  marks: { x: number; date: string; isSimulated: boolean; isRainy: boolean }[];
  avoidedTargetY: number;
  coveredTargetY: number;
}

// De 0 a 100 %, de abajo arriba; los días de izquierda a derecha, del más
// antiguo al más reciente
export function dailyChart(
  days: readonly DailySimulationDay[],
  { width, height }: { width: number; height: number },
): DailyChart {
  const ordered = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const step = ordered.length > 1 ? width / (ordered.length - 1) : 0;
  const yOf = (pct: number): number =>
    Math.round((height - (Math.max(0, Math.min(100, pct)) / 100) * height) * 10) / 10;
  const xOf = (index: number): number => Math.round(index * step * 10) / 10;
  const avoided: string[][] = [[]];
  const covered: string[][] = [[]];
  const avoidedDots: { x: number; y: number }[] = [];
  ordered.forEach((day, index) => {
    if (day.summary === null) {
      avoided.push([]);
      covered.push([]);
      return;
    }
    const dot = { x: xOf(index), y: yOf(day.summary.vehiclesAvoidedPct) };
    avoidedDots.push(dot);
    avoided.at(-1)?.push(`${dot.x},${dot.y}`);
    covered.at(-1)?.push(`${xOf(index)},${yOf(day.summary.requestsCoveredPct)}`);
  });
  const toLines = (parts: string[][]): string[] =>
    parts.filter((part) => part.length > 0).map((part) => part.join(' '));
  return {
    avoided: toLines(avoided),
    covered: toLines(covered),
    avoidedDots,
    marks: ordered.map((day, index) => ({
      x: xOf(index),
      date: day.date,
      isSimulated: day.summary !== null,
      isRainy: day.weather?.isRainy === true,
    })),
    avoidedTargetY: yOf(AVOIDED_TARGET_PCT),
    coveredTargetY: yOf(COVERED_TARGET_PCT),
  };
}

// Lo que dice la gráfica, para quien no la ve
export function dailyChartLabel(days: readonly DailySimulationDay[]): string {
  const simulated = days.filter((day) => day.summary !== null);
  if (simulated.length === 0) return 'Aún no hay días simulados';
  const avoided = simulated.map((day) => day.summary?.vehiclesAvoidedPct ?? 0);
  const covered = simulated.map((day) => day.summary?.requestsCoveredPct ?? 0);
  return (
    `${simulated.length} días simulados. Vehículos evitados entre ` +
    `${Math.min(...avoided)} y ${Math.max(...avoided)} %; solicitudes cubiertas ` +
    `entre ${Math.min(...covered)} y ${Math.max(...covered)} %`
  );
}
