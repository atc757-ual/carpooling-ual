import { translate } from '@jsverse/transloco';
import { ApiError } from '../../../core/models/api-error.model';
import { appLocale, dateTimeFormat } from '../../../core/i18n/app-locale';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { formatDateLabel } from '../publish-trip/publish-trip.utils';
import { addDays, weekdayOf } from '../../../shared/utils/weekdays.util';

// Publicar el mismo viaje otros días (viajes recurrentes): los días que salen
// de los días de la semana elegidos y la fecha «hasta». Las fechas son
// «AAAA-MM-DD», del calendario (sin horas ni zona)

// Como la API: hasta 30 días más y el último, como mucho a un mes de hoy
export const MAX_REPEAT_DATES = 30;
export const MAX_DAYS_AHEAD = 31;
// Por defecto, hasta 4 semanas después del primero
const DEFAULT_WEEKS = 4;

// El último día que se puede elegir en «Hasta»
export function latestRepeatDate(today: string): string {
  return addDays(today, MAX_DAYS_AHEAD);
}

// «Hasta», al empezar: 4 semanas después del primero, sin pasar del límite
export function defaultRepeatUntil(firstDate: string, today: string): string {
  const proposed = addDays(firstDate, DEFAULT_WEEKS * 7 - 1);
  const latest = latestRepeatDate(today);
  return proposed < latest ? proposed : latest;
}

// Los otros días: después del primero y hasta «until», los de esos días de
// la semana (como mucho MAX_REPEAT_DATES)
export function repeatDatesFor(
  firstDate: string,
  weekdays: readonly number[],
  until: string,
): string[] {
  const chosen = new Set(weekdays);
  const dates: string[] = [];
  for (
    let date = addDays(firstDate, 1);
    date <= until && dates.length < MAX_REPEAT_DATES;
    date = addDays(date, 1)
  ) {
    if (chosen.has(weekdayOf(date))) {
      dates.push(date);
    }
  }
  return dates;
}

// Cuántos viajes salen en total: este, los otros días y, si la hay, la vuelta
// de cada uno
export function totalTrips(dateCount: number, hasReturn: boolean): number {
  return (dateCount + 1) * (hasReturn ? 2 : 1);
}

// Los otros días, en la revisión: «27 dic, 3 ene y 10 ene (domingos)»
export function repeatDatesLabel(dates: readonly string[]): string {
  const list = new Intl.ListFormat(appLocale(), { type: 'conjunction' });
  const dayAndMonth = dateTimeFormat({ day: 'numeric', month: 'short' });
  const weekdays = [...new Set(dates.map(weekdayOf))].sort((a, b) => a - b);
  return translate('publish.repeat.reviewDates', {
    dates: list.format(dates.map((date) => dayAndMonth.format(new Date(`${date}T00:00:00`)))),
    weekdays: list.format(weekdays.map((day) => translate(`common.weekdays.plural.${day}`))),
  });
}

// El día que la API no pudo publicar (REPEAT_DATE_REJECTED: su mensaje
// empieza por «Repeat date AAAA-MM-DD»), o null
export function rejectedRepeatDate(error: ApiError): string | null {
  if (error.code !== 'REPEAT_DATE_REJECTED') {
    return null;
  }
  return /^Repeat date (\d{4}-\d{2}-\d{2})/.exec(error.details.message ?? '')?.[1] ?? null;
}

// El error al publicar: si falla uno de los otros días, cuál; si no, el de
// siempre
export function publishErrorMessage(error: ApiError): string {
  const date = rejectedRepeatDate(error);
  return date
    ? translate('publish.repeat.dateRejected', { date: formatDateLabel(date) })
    : getErrorMessage(error);
}
