import type { PickupOutcome } from '../../requests/request-stats.service';
import {
  buildDayCalibration,
  syntheticDayCalibration,
} from './calibration-report';

const PICKUP_AT = new Date('2026-11-28T07:30:00Z');
const MINUTE_MS = 60_000;

function boarded(requestId: string, delayMin: number): PickupOutcome {
  return {
    requestId,
    pickupAt: PICKUP_AT,
    boardedAt: new Date(PICKUP_AT.getTime() + delayMin * MINUTE_MS),
    hasLeftForDelay: false,
  };
}

describe('buildDayCalibration', () => {
  it('compares the planned pick-up with boarding and checks the delay notices', () => {
    const report = buildDayCalibration('2026-11-28', {
      outcomes: [
        boarded('on-time', 1),
        boarded('early', -2),
        boarded('late-warned', 9),
        boarded('late-missed', 7),
        boarded('false-alarm', 2),
        {
          requestId: 'left',
          pickupAt: PICKUP_AT,
          boardedAt: null,
          hasLeftForDelay: true,
        },
      ],
      notified: new Set(['late-warned', 'false-alarm', 'left']),
      thresholdMin: 5,
    });

    expect(report).toEqual({
      day: '2026-11-28',
      isSynthetic: false,
      pickups: 5,
      avgDelayMin: 3.4,
      p50DelayMin: 2,
      p90DelayMin: 9,
      notices: { hits: 2, falseAlarms: 1, missed: 1 },
    });
  });

  it('gives no figures for a day without pick-ups', () => {
    expect(
      buildDayCalibration('2026-11-28', {
        outcomes: [],
        notified: new Set(),
        thresholdMin: 5,
      }),
    ).toMatchObject({
      pickups: 0,
      avgDelayMin: null,
      p50DelayMin: null,
      p90DelayMin: null,
      notices: { hits: 0, falseAlarms: 0, missed: 0 },
    });
  });
});

describe('syntheticDayCalibration', () => {
  it('is marked as synthetic and always the same for the same day', () => {
    const first = syntheticDayCalibration('2026-11-28', 5);

    expect(first.isSynthetic).toBe(true);
    expect(syntheticDayCalibration('2026-11-28', 5)).toEqual(first);
    expect(syntheticDayCalibration('2026-11-27', 5)).not.toEqual(first);
  });

  it('gives believable figures: 15-60 pick-ups and mostly right notices', () => {
    const days = Array.from({ length: 30 }, (_, index) =>
      syntheticDayCalibration(
        `2026-11-${String(index + 1).padStart(2, '0')}`,
        5,
      ),
    );

    for (const { pickups, notices, p50DelayMin } of days) {
      expect(pickups).toBeGreaterThanOrEqual(15);
      expect(pickups).toBeLessThanOrEqual(60);
      expect(p50DelayMin).not.toBeNull();
      expect(notices.hits + notices.missed).toBeGreaterThanOrEqual(0);
    }
    const totals = days.reduce(
      (sum, { notices }) => ({
        hits: sum.hits + notices.hits,
        falseAlarms: sum.falseAlarms + notices.falseAlarms,
      }),
      { hits: 0, falseAlarms: 0 },
    );
    expect(totals.hits).toBeGreaterThan(totals.falseAlarms);
  });
});
