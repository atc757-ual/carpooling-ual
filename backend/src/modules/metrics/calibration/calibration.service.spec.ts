import type { ConfigService } from '@nestjs/config';
import type { NotificationsService } from '../../notifications/notifications.service';
import type { RequestStatsService } from '../../requests/request-stats.service';
import type { SettingsService } from '../../settings/settings.service';
import { CALIBRATION_DAYS, CalibrationService } from './calibration.service';

// Mediodía del 29 en Madrid: el informe va del 30 de octubre al 28 de noviembre
const NOW = new Date('2026-11-29T11:00:00Z');
const MINUTE_MS = 60_000;

describe('CalibrationService', () => {
  const pickupAt = new Date('2026-11-28T07:30:00Z');
  const pickupOutcomes = jest.fn().mockResolvedValue([
    {
      requestId: 'r1',
      pickupAt,
      boardedAt: new Date(pickupAt.getTime() + 9 * MINUTE_MS),
      hasLeftForDelay: false,
    },
  ]);
  const requestsNotified = jest.fn().mockResolvedValue(new Set(['r1']));

  const settings = {
    get: jest.fn().mockResolvedValue({ delayThresholdMin: 5 }),
  };

  function service(isSynthetic: boolean): CalibrationService {
    return new CalibrationService(
      { pickupOutcomes } as unknown as RequestStatsService,
      { requestsNotified } as unknown as NotificationsService,
      settings as unknown as SettingsService,
      { get: () => isSynthetic } as unknown as ConfigService,
    );
  }

  it('reports the last 30 days up to yesterday with the real figures', async () => {
    const report = await service(false).getReport(NOW);

    expect(report.thresholdMin).toBe(5);
    expect(report.days).toHaveLength(CALIBRATION_DAYS);
    expect(report.days[0]).toMatchObject({
      day: '2026-11-28',
      isSynthetic: false,
      pickups: 1,
      notices: { hits: 1, falseAlarms: 0, missed: 0 },
    });
    expect(report.days.at(-1)?.day).toBe('2026-10-30');
    expect(report.days[1]).toMatchObject({ isSynthetic: false, pickups: 0 });
    expect(requestsNotified).toHaveBeenCalledWith('trip_delayed', ['r1']);
  });

  it('fills only the days without real pick-ups with synthetic figures', async () => {
    const report = await service(true).getReport(NOW);

    expect(report.days[0]).toMatchObject({ isSynthetic: false, pickups: 1 });
    expect(report.days.slice(1).every(({ isSynthetic }) => isSynthetic)).toBe(
      true,
    );
  });

  it('measures with the threshold set in the panel', async () => {
    // 9 min de espera: con 10 de umbral, el aviso sobraba
    settings.get.mockResolvedValueOnce({ delayThresholdMin: 10 });

    const report = await service(false).getReport(NOW);

    expect(report.thresholdMin).toBe(10);
    expect(report.days[0]).toMatchObject({
      notices: { hits: 0, falseAlarms: 1, missed: 0 },
    });
  });
});
