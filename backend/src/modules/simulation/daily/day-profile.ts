import type { ScenarioConfig } from '../scenario-config';
import {
  CALENDAR_VERSION,
  COURSE_FIRST_DAY,
  COURSE_LAST_DAY,
  HOLIDAYS,
  PERIODS,
  UAL_CALENDAR_SOURCE,
} from './data/calendar-2026-2027';
import {
  ATTENDANCE_BY_WEEKDAY,
  EXAMS_ATTENDANCE,
  type Factor,
  FACTORS_VERSION,
  NON_TEACHING_ATTENDANCE,
} from './data/day-factors';

export type { Factor } from './data/day-factors';

export const DAY_TYPES = [
  'teaching',
  'exams',
  'non_teaching',
  'holiday',
  'weekend',
] as const;
export type DayType = (typeof DAY_TYPES)[number];

// El perfil de una fecha: de qué tipo es, cuánta gente viene y con qué
// semilla se simula. Es la fuente de verdad del día simulado
export interface DayProfile {
  date: string;
  seed: number;
  dayType: DayType;
  attendance: Factor;
  // El motivo de un festivo (p. ej. «Inmaculada Concepción»)
  note: string | null;
  isSimulated: boolean;
  calendarVersion: string;
}

export class DateOutOfCalendarError extends Error {
  constructor(readonly date: string) {
    super('The date ' + date + ' is outside the academic calendar');
  }
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const WEEKEND_DAYS = new Set([0, 6]);
const HOLIDAY_BY_DATE = new Map(HOLIDAYS.map((day) => [day.date, day]));
const NO_ONE: Factor = {
  value: 0,
  source: UAL_CALENDAR_SOURCE,
  isAssumption: false,
};

// La semilla sale de la fecha: 2026-12-09 → 20261209
export function seedOf(date: string): number {
  return Number(date.replaceAll('-', ''));
}

function isValidDate(date: string): boolean {
  if (!DATE_PATTERN.test(date)) return false;
  const parsed = new Date(date + 'T12:00:00Z');
  return (
    !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date)
  );
}

// Día de la semana de la fecha (0 domingo … 6 sábado), sin depender de la
// zona horaria de la máquina
function weekdayOf(date: string): number {
  return new Date(date + 'T12:00:00Z').getUTCDay();
}

function workdayOf(date: string): { dayType: DayType; attendance: Factor } {
  const period = PERIODS.find(({ from, to }) => from <= date && date <= to);
  if (period?.type === 'teaching') {
    return {
      dayType: 'teaching',
      attendance: ATTENDANCE_BY_WEEKDAY[weekdayOf(date)],
    };
  }
  if (period?.type === 'exams') {
    return { dayType: 'exams', attendance: EXAMS_ATTENDANCE };
  }
  return { dayType: 'non_teaching', attendance: NON_TEACHING_ATTENDANCE };
}

export function dayProfileOf(date: string): DayProfile {
  if (!isValidDate(date) || date < COURSE_FIRST_DAY || date > COURSE_LAST_DAY) {
    throw new DateOutOfCalendarError(date);
  }
  const base = {
    date,
    seed: seedOf(date),
    calendarVersion: CALENDAR_VERSION + '+' + FACTORS_VERSION,
  };
  if (WEEKEND_DAYS.has(weekdayOf(date))) {
    return {
      ...base,
      dayType: 'weekend',
      attendance: NO_ONE,
      note: null,
      isSimulated: false,
    };
  }
  const holiday = HOLIDAY_BY_DATE.get(date);
  if (holiday) {
    return {
      ...base,
      dayType: 'holiday',
      attendance: { ...NO_ONE, source: holiday.source },
      note: holiday.name,
      isSimulated: false,
    };
  }
  return { ...base, ...workdayOf(date), note: null, isSimulated: true };
}

// Aplica la asistencia del día a los estudiantes del escenario; el personal
// (parameters.staffUsers) viene igual todos los días laborables
export function applyDayProfile(
  config: ScenarioConfig,
  profile: DayProfile,
): ScenarioConfig {
  return {
    ...config,
    users: Math.round(config.users * profile.attendance.value),
  };
}
