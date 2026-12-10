import { datesBetween, todayInMadrid, yesterdayInMadrid } from './madrid-date';

describe('madrid dates', () => {
  it('takes yesterday in Madrid, not in UTC', () => {
    // 00:30 del día 10 en Madrid (invierno, UTC+1)
    expect(yesterdayInMadrid(new Date('2026-12-09T23:30:00Z'))).toBe(
      '2026-12-09',
    );
    // 23:30 del día 9 en Madrid
    expect(yesterdayInMadrid(new Date('2026-12-09T22:30:00Z'))).toBe(
      '2026-12-08',
    );
  });

  it('keeps the date across the summer time change', () => {
    // 00:30 del 29/03/2027 en Madrid (verano, UTC+2)
    expect(todayInMadrid(new Date('2027-03-28T22:30:00Z'))).toBe('2027-03-29');
    expect(datesBetween('2027-03-27', '2027-03-29')).toEqual([
      '2027-03-27',
      '2027-03-28',
      '2027-03-29',
    ]);
  });

  it('gives no dates when the start is after the end', () => {
    expect(datesBetween('2026-12-03', '2026-12-02')).toEqual([]);
  });
});
