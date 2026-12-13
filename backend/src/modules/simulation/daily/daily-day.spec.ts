import { simulateDay } from '../engine/agent-replica';
import { createDayRandom } from '../engine/population';
import type { ScenarioConfig } from '../scenario-config';
import { applyDayProfile, dayProfileOf } from './day-profile';
import { type DailyJob, runDailyJob } from './daily-day';

const BASELINE: ScenarioConfig = {
  code: 'S0',
  name: 'Base',
  users: 800,
  adoptionRate: 0,
  modalSplit: { own_car: 0.36, public_transport: 0.6, other: 0.04 },
  timeWindowMin: 15,
  parameters: { staffUsers: 100 },
};

function jobOn(date: string, overrides: Partial<DailyJob> = {}): DailyJob {
  return {
    profile: dayProfileOf(date),
    scenario: { ...BASELINE, code: 'S1', adoptionRate: 0.3 },
    baseline: BASELINE,
    settings: { delayThresholdMin: 5, maxSeatsPerRequest: 1 },
    weather: null,
    twinSnapshot: null,
    ...overrides,
  };
}

describe('runDailyJob', () => {
  it('gives the same day for the same date', () => {
    const first = runDailyJob(jobOn('2026-12-03'));
    const second = runDailyJob(jobOn('2026-12-03'));

    const { matchingP95Ms: firstMs, ...firstMetrics } = first.metrics;
    const { matchingP95Ms: secondMs, ...secondMetrics } = second.metrics;
    expect(firstMs).toBeGreaterThanOrEqual(0);
    expect(secondMs).toBeGreaterThanOrEqual(0);
    expect(secondMetrics).toEqual(firstMetrics);
    expect(second.trips).toEqual(first.trips);
    expect(second.delays).toEqual(first.delays);
    expect(first.metrics.seed).toBe(20261203);
  });

  it('compares with S0 of the same seed and the same attendance', () => {
    const job = jobOn('2026-12-04');

    const output = runDailyJob(job);

    const base = simulateDay(
      applyDayProfile(BASELINE, job.profile),
      createDayRandom(job.profile.seed),
    );
    expect(output.metrics.baselineVehiclesUsed).toBe(Math.round(base.vehicles));
  });

  it('takes the real alert threshold of the platform', () => {
    const output = runDailyJob(
      jobOn('2026-12-03', {
        settings: { delayThresholdMin: 30, maxSeatsPerRequest: 1 },
      }),
    );

    expect(output.delays.alerts).toBe(0);
    expect(output.trips.length).toBeGreaterThan(0);
  });

  it('counts every request without a seat by its reason', () => {
    const output = runDailyJob(jobOn('2026-12-03'));

    const total = Object.values(output.unmatchedByReason).reduce(
      (sum, count) => sum + count,
      0,
    );
    expect(total).toBeGreaterThan(0);
  });
});
