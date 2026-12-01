import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { madridDay, madridDayKey } from '../../../shared/time/madrid-day';
import { SettingsService } from '../../settings/settings.service';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  RequestStatsService,
  type PickupOutcome,
} from '../../requests/request-stats.service';
import {
  buildDayCalibration,
  syntheticDayCalibration,
  type DayCalibration,
} from './calibration-report';

// Días que enseña el informe (hasta ayer: hoy aún no ha terminado)
export const CALIBRATION_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

export interface CalibrationReport {
  // El umbral con el que el gemelo avisa del retraso (y con el que se mide)
  thresholdMin: number;
  // Del más reciente al más antiguo
  days: DayCalibration[];
}

// Informe de calibración del gemelo (demostración de su ciclo de mejora): lo
// que predijo frente a lo que pasó, día a día. Se calcula al pedirlo, sin
// guardar nada; cada módulo da sus datos (solicitudes y avisos). Con
// CALIBRATION_SYNTHETIC, los días sin recogidas salen con cifras sintéticas,
// marcadas, que nunca se mezclan con las reales
@Injectable()
export class CalibrationService {
  private readonly isSyntheticEnabled: boolean;

  constructor(
    private readonly requestStats: RequestStatsService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    configService: ConfigService,
  ) {
    this.isSyntheticEnabled = configService.get<boolean>(
      'calibrationSynthetic',
      false,
    );
  }

  async getReport(now = new Date()): Promise<CalibrationReport> {
    const today = madridDay(now).start;
    // El mediodía de cada uno de los días anteriores: su nombre en Madrid
    const dayKeys = Array.from({ length: CALIBRATION_DAYS }, (_, index) =>
      madridDayKey(new Date(today.getTime() - (index + 0.5) * DAY_MS)),
    );
    const from = madridDay(
      new Date(today.getTime() - (CALIBRATION_DAYS - 0.5) * DAY_MS),
    ).start;
    const outcomes = await this.requestStats.pickupOutcomes(from, today);
    const notified = await this.notifications.requestsNotified(
      'trip_delayed',
      outcomes.map(({ requestId }) => requestId),
    );
    const byDay = groupByDay(outcomes);
    // El umbral de ahora (si se cambia, los días anteriores se miden con él)
    const { delayThresholdMin } = await this.settings.get();
    return {
      thresholdMin: delayThresholdMin,
      days: dayKeys.map((day) => {
        const dayOutcomes = byDay.get(day) ?? [];
        return dayOutcomes.length === 0 && this.isSyntheticEnabled
          ? syntheticDayCalibration(day, delayThresholdMin)
          : buildDayCalibration(day, {
              outcomes: dayOutcomes,
              notified,
              thresholdMin: delayThresholdMin,
            });
      }),
    };
  }
}

function groupByDay(
  outcomes: readonly PickupOutcome[],
): Map<string, PickupOutcome[]> {
  const byDay = new Map<string, PickupOutcome[]>();
  for (const outcome of outcomes) {
    const day = madridDayKey(outcome.pickupAt);
    byDay.set(day, [...(byDay.get(day) ?? []), outcome]);
  }
  return byDay;
}
