import type { DailyDayEvidence } from '../../simulation/daily/daily-evidence.service';
import {
  delayThresholdDraft,
  evaluateRules,
  timeWindowDraft,
} from './suggestion-rules';

function dayWith(
  index: number,
  overrides: Partial<DailyDayEvidence> = {},
): DailyDayEvidence {
  return {
    date: `2026-12-${String(20 - index).padStart(2, '0')}`,
    delayThresholdMin: 5,
    timeWindowMin: 15,
    alerts: 0,
    left: 0,
    stranded: 0,
    delayedPassengers: 0,
    nearThresholdPassengers: 0,
    unmatchedByReason: { no_seats: 10, out_of_window: 0, no_driver: 10 },
    ...overrides,
  };
}

const days = (count: number, overrides: Partial<DailyDayEvidence> = {}) =>
  Array.from({ length: count }, (_, index) => dayWith(index, overrides));

describe('delayThresholdDraft', () => {
  it('raises the threshold when most alerted passengers boarded anyway', () => {
    const draft = delayThresholdDraft(days(5, { alerts: 10, left: 3 }), 5);

    expect(draft).toMatchObject({
      rule: 'delay_threshold',
      target: 'platform',
      settingName: 'delayThresholdMin',
      currentValue: 5,
      proposedValue: 7,
      evidence: { figures: { alerts: 50, stayed: 35 } },
    });
    expect(draft?.evidence.days).toHaveLength(5);
    expect(draft?.evidence.text).toContain('70 %');
    expect(draft?.evidence.text).toContain('Sale de la simulación diaria');
  });

  it('lowers it when many waited almost the threshold without an alert', () => {
    const draft = delayThresholdDraft(
      days(5, { delayedPassengers: 10, nearThresholdPassengers: 3 }),
      5,
    );

    expect(draft).toMatchObject({ currentValue: 5, proposedValue: 3 });
    expect(draft?.evidence.text).toContain('esperó casi el umbral');
  });

  it('keeps the limits of the setting', () => {
    expect(
      delayThresholdDraft(days(5, { delayThresholdMin: 30, alerts: 10 }), 30),
    ).toBeNull();
    expect(
      delayThresholdDraft(
        days(5, {
          delayThresholdMin: 1,
          delayedPassengers: 10,
          nearThresholdPassengers: 9,
        }),
        1,
      ),
    ).toBeNull();
    expect(
      delayThresholdDraft(days(5, { delayThresholdMin: 29, alerts: 10 }), 29)
        ?.proposedValue,
    ).toBe(30);
  });

  it('needs enough days, enough cases and days with the current threshold', () => {
    expect(delayThresholdDraft(days(4, { alerts: 10 }), 5)).toBeNull();
    expect(delayThresholdDraft(days(5, { alerts: 3 }), 5)).toBeNull();
    expect(delayThresholdDraft(days(5, { alerts: 10 }), 7)).toBeNull();
    expect(delayThresholdDraft(days(5, { alerts: 10, left: 6 }), 5)).toBeNull();
  });
});

describe('timeWindowDraft', () => {
  it('widens the time window of the simulation when the hour leaves many without a seat', () => {
    const draft = timeWindowDraft(
      days(5, {
        unmatchedByReason: { no_seats: 3, out_of_window: 4, no_driver: 3 },
      }),
    );

    expect(draft).toMatchObject({
      rule: 'time_window',
      target: 'simulation',
      settingName: 'dailySimulationTimeWindowMin',
      currentValue: 15,
      proposedValue: 25,
      evidence: { figures: { outOfWindow: 20, unmatched: 50 } },
    });
  });

  it('proposes nothing without the window, with few days or with few out of window', () => {
    expect(timeWindowDraft([])).toBeNull();
    expect(timeWindowDraft(days(5, { timeWindowMin: null }))).toBeNull();
    expect(
      timeWindowDraft(
        days(4, {
          unmatchedByReason: { no_seats: 0, out_of_window: 9, no_driver: 0 },
        }),
      ),
    ).toBeNull();
    expect(timeWindowDraft(days(5))).toBeNull();
    expect(
      timeWindowDraft(
        days(5, {
          timeWindowMin: 120,
          unmatchedByReason: { no_seats: 0, out_of_window: 9, no_driver: 0 },
        }),
      ),
    ).toBeNull();
  });
});

describe('evaluateRules', () => {
  it('gives at most one draft per rule', () => {
    const drafts = evaluateRules(
      days(5, {
        alerts: 10,
        left: 1,
        unmatchedByReason: { no_seats: 0, out_of_window: 9, no_driver: 1 },
      }),
      { delayThresholdMin: 5 },
    );

    expect(drafts.map((draft) => draft.rule)).toEqual([
      'delay_threshold',
      'time_window',
    ]);
  });
});
