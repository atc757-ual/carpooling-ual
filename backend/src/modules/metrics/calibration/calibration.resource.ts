import { ApiProperty } from '@nestjs/swagger';
import type { CalibrationReport } from './calibration.service';
import type { DayCalibration } from './calibration-report';

export class DelayNoticeAccuracyResource {
  @ApiProperty({
    example: 9,
    description:
      'Delay notices that were right (the driver was late, or the passenger left the trip)',
  })
  hits: number;

  @ApiProperty({
    example: 2,
    description: 'Delay notices whose passenger boarded on time',
  })
  falseAlarms: number;

  @ApiProperty({
    example: 1,
    description: 'Late pick-ups without a delay notice',
  })
  missed: number;
}

export class DayCalibrationResource {
  @ApiProperty({ example: '2026-11-28', description: 'Day in Madrid' })
  day: string;

  @ApiProperty({
    example: false,
    description:
      'Synthetic figures (demo with CALIBRATION_SYNTHETIC, only on days without real pick-ups), never mixed with real ones',
  })
  isSynthetic: boolean;

  @ApiProperty({
    example: 34,
    description: 'Pick-ups where the passenger boarded',
  })
  pickups: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1.8,
    description:
      'Average minutes between the planned pick-up and boarding (negative if earlier); null without pick-ups',
  })
  avgDelayMin: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 0.9 })
  p50DelayMin: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 7.4 })
  p90DelayMin: number | null;

  @ApiProperty({ type: DelayNoticeAccuracyResource })
  notices: DelayNoticeAccuracyResource;
}

// Lo que el gemelo predijo frente a lo que pasó, día a día
export class CalibrationReportResource {
  @ApiProperty({ example: 'CalibrationReport' })
  '@type': string;

  @ApiProperty({
    example: 5,
    description:
      'Minutes of expected wait from which the twin warns of a delay',
  })
  thresholdMin: number;

  @ApiProperty({
    type: [DayCalibrationResource],
    description: 'The last 30 days up to yesterday, newest first',
  })
  days: DayCalibrationResource[];
}

export function toCalibrationReportResource({
  thresholdMin,
  days,
}: CalibrationReport): CalibrationReportResource {
  return {
    '@type': 'CalibrationReport',
    thresholdMin,
    days: days.map((day: DayCalibration) => ({
      ...day,
      notices: { ...day.notices },
    })),
  };
}
