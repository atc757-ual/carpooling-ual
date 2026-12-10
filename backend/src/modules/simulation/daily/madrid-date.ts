// Las fechas de la simulación diaria son de Almería (Europe/Madrid), no UTC:
// a las 00:30 de Madrid ya es el día siguiente aunque en UTC no lo sea
const MADRID_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const DAY_MS = 24 * 60 * 60 * 1000;

// Suma días a una fecha AAAA-MM-DD (a mediodía UTC: sin saltos de horario)
function addDays(date: string, days: number): string {
  const noon = new Date(date + 'T12:00:00Z').getTime();
  return new Date(noon + days * DAY_MS).toISOString().slice(0, 10);
}

export function todayInMadrid(now: Date): string {
  return MADRID_DATE.format(now);
}

export function yesterdayInMadrid(now: Date): string {
  return addDays(todayInMadrid(now), -1);
}

// Las fechas de from a to, las dos incluidas (vacío si from es posterior)
export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}
