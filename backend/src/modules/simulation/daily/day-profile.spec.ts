import type { ScenarioConfig } from '../scenario-config';
import {
  COURSE_FIRST_DAY,
  COURSE_LAST_DAY,
  HOLIDAYS,
  PERIODS,
} from './data/calendar-2026-2027';
import {
  ATTENDANCE_BY_WEEKDAY,
  EXAMS_ATTENDANCE,
  NON_TEACHING_ATTENDANCE,
} from './data/day-factors';
import {
  applyDayProfile,
  DateOutOfCalendarError,
  dayProfileOf,
  seedOf,
} from './day-profile';

const S1: ScenarioConfig = {
  code: 'S1',
  name: 'Carpooling básico',
  users: 1000,
  adoptionRate: 0.3,
  modalSplit: { own_car: 0.4, public_transport: 0.6 },
  timeWindowMin: 15,
  parameters: { staffUsers: 1479 },
};

describe('seedOf', () => {
  it('takes the seed from the date', () => {
    expect(seedOf('2026-12-09')).toBe(20261209);
  });
});

describe('dayProfileOf', () => {
  it('uses the wifi Wednesday as the reference', () => {
    const profile = dayProfileOf('2026-11-04');

    expect(profile).toMatchObject({
      date: '2026-11-04',
      seed: 20261104,
      dayType: 'teaching',
      isSimulated: true,
      note: null,
    });
    expect(profile.attendance.value).toBe(1);
    expect(profile.calendarVersion).toContain('ual-grados-2026-27');
  });

  it('takes the attendance of the weekday on teaching days', () => {
    expect(dayProfileOf('2026-12-11').attendance).toBe(
      ATTENDANCE_BY_WEEKDAY[5],
    );
    expect(dayProfileOf('2026-12-14').attendance.value).toBe(0.9);
  });

  it('does not simulate weekends', () => {
    expect(dayProfileOf('2026-12-05')).toMatchObject({
      dayType: 'weekend',
      isSimulated: false,
    });
    // Festivo en domingo: cuenta como fin de semana
    expect(dayProfileOf('2027-02-28').dayType).toBe('weekend');
  });

  it('does not simulate holidays and keeps their reason', () => {
    const profile = dayProfileOf('2026-12-08');

    expect(profile).toMatchObject({
      dayType: 'holiday',
      note: 'Inmaculada Concepción',
      isSimulated: false,
    });
    expect(profile.attendance.value).toBe(0);
    expect(dayProfileOf('2027-06-24').note).toContain('Almería');
  });

  it('tells exams from teaching', () => {
    expect(dayProfileOf('2027-01-12')).toMatchObject({
      dayType: 'exams',
      attendance: EXAMS_ATTENDANCE,
    });
    expect(dayProfileOf('2027-07-09').dayType).toBe('exams');
  });

  it('treats Christmas, Easter and other academic activities as non teaching', () => {
    for (const date of [
      '2026-12-23',
      '2027-03-23',
      '2027-01-27',
      '2026-09-10',
    ]) {
      expect(dayProfileOf(date)).toMatchObject({
        dayType: 'non_teaching',
        attendance: NON_TEACHING_ATTENDANCE,
        isSimulated: true,
      });
    }
  });

  it('rejects dates outside the calendar or not valid', () => {
    for (const date of ['2026-08-31', '2027-09-05', '2027-02-30', 'tomorrow']) {
      expect(() => dayProfileOf(date)).toThrow(DateOutOfCalendarError);
    }
  });
});

describe('applyDayProfile', () => {
  it('scales the students by the attendance and keeps the rest', () => {
    const config = applyDayProfile(S1, dayProfileOf('2026-12-11'));

    expect(config).toEqual({ ...S1, users: 700 });
  });
});

describe('calendar and factors', () => {
  it('cites a source or flags an assumption for every factor', () => {
    const factors = [
      ...Object.values(ATTENDANCE_BY_WEEKDAY),
      EXAMS_ATTENDANCE,
      NON_TEACHING_ATTENDANCE,
    ];
    for (const factor of factors) {
      expect(factor.source !== null || factor.isAssumption).toBe(true);
    }
  });

  it('has ordered periods inside the course, without overlaps', () => {
    let previousEnd = '';
    for (const { from, to } of PERIODS) {
      expect(from > previousEnd).toBe(true);
      expect(from <= to).toBe(true);
      expect(from >= COURSE_FIRST_DAY && to <= COURSE_LAST_DAY).toBe(true);
      previousEnd = to;
    }
  });

  it('lists only weekday holidays inside the course', () => {
    for (const { date, source } of HOLIDAYS) {
      expect(dayProfileOf(date).dayType).toBe('holiday');
      expect(source).toMatch(/^https:\/\//);
    }
  });
});
