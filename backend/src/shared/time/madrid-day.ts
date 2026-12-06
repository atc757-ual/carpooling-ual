const MINUTE_MS = 60_000;
const TIME_ZONE = 'Europe/Madrid';

// Minutos que Madrid va por delante de UTC en ese instante (60 o 120)
function madridOffsetMin(date: Date): number {
  const inZone = (timeZone: string) =>
    Date.parse(date.toLocaleString('en-US', { timeZone }));
  return (inZone(TIME_ZONE) - inZone('UTC')) / MINUTE_MS;
}

// El día de esa fecha en Madrid, como AAAA-MM-DD
export function madridDayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(date);
}

// El día de esa fecha en Madrid, de las 00:00 a las 24:00. La usan la
// reubicación y el informe de calibración
export function madridDay(date: Date): { start: Date; end: Date } {
  const midnight = (utcMidnight: Date) =>
    new Date(utcMidnight.getTime() - madridOffsetMin(utcMidnight) * MINUTE_MS);
  const utcStart = new Date(`${madridDayKey(date)}T00:00:00Z`);
  return {
    start: midnight(utcStart),
    end: midnight(new Date(utcStart.getTime() + 24 * 60 * MINUTE_MS)),
  };
}
