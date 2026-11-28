import { madridDay, madridDayKey } from './madrid-day';

describe('madridDay', () => {
  it('goes from midnight to midnight in Madrid, in winter and in summer', () => {
    // 00:30 del 24 en Madrid: ya es el día 24
    expect(madridDay(new Date('2026-11-23T23:30:00Z'))).toEqual({
      start: new Date('2026-11-23T23:00:00Z'),
      end: new Date('2026-11-24T23:00:00Z'),
    });
    expect(madridDay(new Date('2026-07-01T10:00:00Z'))).toEqual({
      start: new Date('2026-06-30T22:00:00Z'),
      end: new Date('2026-07-01T22:00:00Z'),
    });
  });

  it('names the day in Madrid as YYYY-MM-DD', () => {
    expect(madridDayKey(new Date('2026-11-23T23:30:00Z'))).toBe('2026-11-24');
  });
});
