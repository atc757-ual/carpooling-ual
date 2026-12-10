import { dayOn, HOLIDAY, RAINY_DAY } from './daily.testing';
import {
  clockTime,
  dayTypeLabel,
  factorOrigin,
  formatPct,
  longDate,
  shortDate,
  unmatchedShares,
  weatherLabel,
} from './daily-labels';

describe('daily labels', () => {
  it('formats dates, percentages and clock times in Spanish', () => {
    expect(shortDate('2026-12-09')).toBe('09/12');
    expect(longDate('2026-12-09')).toBe('miércoles, 9 de diciembre de 2026');
    expect(formatPct(9.23)).toBe('9,23 %');
    expect(clockTime(485)).toBe('08:05');
  });

  it('names the day type with the reason of a holiday', () => {
    expect(dayTypeLabel(HOLIDAY)).toBe('Festivo (Inmaculada Concepción)');
    expect(dayTypeLabel(dayOn('2026-12-03'))).toBe('Docencia');
  });

  it('tells rain, dry days, days without data and days not simulated', () => {
    expect(weatherLabel(RAINY_DAY)).toBe('Lluvia, 3,2 mm');
    expect(
      weatherLabel(
        dayOn('2026-12-03', { weather: { precipitationMm: 0, maxTempC: 21, isRainy: false } }),
      ),
    ).toBe('Seco, 0 mm');
    expect(weatherLabel(dayOn('2026-12-03'))).toBe('Sin dato');
    expect(weatherLabel(HOLIDAY)).toBe('—');
  });

  it('marks a factor without source as an assumption', () => {
    expect(factorOrigin({ value: 0.9, source: null, isAssumption: true })).toBe('Supuesto');
    expect(factorOrigin({ value: 0, source: 'https://ual.es', isAssumption: false })).toBe(
      'Fuente',
    );
  });

  it('shares the requests without a seat by reason', () => {
    expect(unmatchedShares(dayOn('2026-12-03'))).toEqual([
      { label: 'no había plazas', pct: 40 },
      { label: 'fuera de margen', pct: 35 },
      { label: 'sin conductor', pct: 25 },
    ]);
    expect(unmatchedShares(HOLIDAY)).toEqual([]);
    expect(
      unmatchedShares(
        dayOn('2026-12-03', { unmatchedByReason: { no_seats: 0, out_of_window: 0, no_driver: 0 } }),
      ),
    ).toEqual([]);
  });
});
