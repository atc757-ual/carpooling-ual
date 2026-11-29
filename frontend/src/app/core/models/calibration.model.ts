// GET /api/admin/calibration: lo que el gemelo predijo frente a lo que pasó,
// día a día (los últimos 30 hasta ayer, el más reciente primero)
export interface DelayNoticeAccuracy {
  hits: number;
  falseAlarms: number;
  missed: number;
}

export interface DayCalibration {
  // AAAA-MM-DD en Madrid
  day: string;
  // Cifras sintéticas de la demo (solo en días sin recogidas reales)
  isSynthetic: boolean;
  pickups: number;
  avgDelayMin: number | null;
  p50DelayMin: number | null;
  p90DelayMin: number | null;
  notices: DelayNoticeAccuracy;
}

export interface CalibrationReport {
  '@type'?: 'CalibrationReport';
  thresholdMin: number;
  days: DayCalibration[];
}
