import { CalibrationReport, DayCalibration } from '../../../core/models/calibration.model';
import { summarizeCalibration } from './calibration-summary';

function day(overrides: Partial<DayCalibration> = {}): DayCalibration {
  return {
    day: '2026-11-28',
    isSynthetic: false,
    pickups: 10,
    avgDelayMin: 2,
    p50DelayMin: 1,
    p90DelayMin: 6,
    notices: { hits: 3, falseAlarms: 1, missed: 0 },
    ...overrides,
  };
}

function report(days: DayCalibration[]): CalibrationReport {
  return { thresholdMin: 5, days };
}

describe('summarizeCalibration', () => {
  it('adds up the 30 days, weighting the delay by pick-ups', () => {
    const summary = summarizeCalibration(
      report([day(), day({ pickups: 30, avgDelayMin: 4 }), day({ pickups: 0, avgDelayMin: null })]),
    );

    expect(summary).toMatchObject({
      pickups: 40,
      avgDelayMin: 3.5,
      noticePrecision: 0.75,
      noticePrecisionLabel: '75 %',
      missed: 0,
      hasSynthetic: false,
      thresholdMin: 5,
    });
    expect(summary.suggestion).toContain('parece razonable');
  });

  it('suggests raising the threshold with too many false alarms', () => {
    const summary = summarizeCalibration(
      report([day({ notices: { hits: 1, falseAlarms: 3, missed: 0 } })]),
    );

    expect(summary.suggestion).toContain('subir el umbral de 5 min');
  });

  it('suggests lowering it when more delays went unnoticed than were warned', () => {
    const summary = summarizeCalibration(
      report([day({ notices: { hits: 1, falseAlarms: 0, missed: 4 } })]),
    );

    expect(summary.suggestion).toContain('bajar el umbral de 5 min');
  });

  it('tells there is nothing to compare yet and flags synthetic days', () => {
    const summary = summarizeCalibration(
      report([
        day({
          isSynthetic: true,
          pickups: 0,
          avgDelayMin: null,
          notices: { hits: 0, falseAlarms: 0, missed: 0 },
        }),
      ]),
    );

    expect(summary).toMatchObject({
      pickups: 0,
      avgDelayMin: null,
      noticePrecision: null,
      noticePrecisionLabel: '—',
      hasSynthetic: true,
    });
    expect(summary.suggestion).toContain('Aún no hay');
  });
});
