import type { DailySimulationDay } from '../entities/daily-simulation-day.entity';

// Un día que sigue «en curso» pasado este tiempo se quedó a medias (p. ej.
// se reinició el servidor): se repite
export const STALE_RUNNING_MS = 60 * 60 * 1000;
// Un día sin tiempo se vuelve a intentar pasado este tiempo, si hay clave de
// AEMET: AEMET publica los valores diarios con unos días de retraso
export const WEATHER_RETRY_MS = 6 * 60 * 60 * 1000;
const DONE_STATUSES = new Set(['ok', 'empty']);

export type DayState = Pick<
  DailySimulationDay,
  'date' | 'status' | 'updatedAt'
>;

// Si hay que simular (o repetir) el día: falta, falló, se quedó a medias o
// está sin tiempo y ya se puede pedir otra vez
export function needsRun(
  day: DayState | undefined,
  { now, canFetchWeather }: { now: Date; canFetchWeather: boolean },
): boolean {
  if (day === undefined || day.status === 'failed') return true;
  if (DONE_STATUSES.has(day.status)) return false;
  const age = now.getTime() - day.updatedAt.getTime();
  if (day.status === 'no_weather') {
    return canFetchWeather && age > WEATHER_RETRY_MS;
  }
  return age > STALE_RUNNING_MS;
}
