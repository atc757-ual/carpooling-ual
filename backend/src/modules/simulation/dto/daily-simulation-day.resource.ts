import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DAY_TYPES, type DayType } from '../daily/day-profile';
import {
  DAILY_DAY_STATUSES,
  type DailyDayStatus,
} from '../daily/daily-simulation.types';
import { leftOf, searchedOf } from '../engine/delays';
import type { DailySimulationDay } from '../entities/daily-simulation-day.entity';

export function dailyDayHref(date: string): string {
  return `/api/admin/daily-simulation/days/${date}`;
}

class FactorResource {
  @ApiProperty({ example: 0.7 })
  value: number;

  @ApiProperty({ type: String, nullable: true, description: 'Source (URL)' })
  source: string | null;

  @ApiProperty({ description: 'Declared assumption, tested in sensitivity' })
  isAssumption: boolean;
}

class DaySettingsResource {
  @ApiProperty({ example: 5, description: 'Real alert threshold used' })
  delayThresholdMin: number;

  @ApiProperty({ example: 1 })
  maxSeatsPerRequest: number;

  @ApiPropertyOptional({
    example: 15,
    description:
      'Time window used, in minutes (days before it was recorded do not have it)',
  })
  timeWindowMin?: number;
}

class DayWeatherResource {
  @ApiProperty({ example: 3.2 })
  precipitationMm: number;

  @ApiProperty({ type: Number, nullable: true, example: 19.4 })
  maxTempC: number | null;

  @ApiProperty({ description: 'Precipitation of 1 mm or more' })
  isRainy: boolean;
}

class DelayTallyResource {
  @ApiProperty({ description: 'Passengers alerted of a late driver' })
  alerts: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Passengers who looked for another trip without giving up their seat; null on days simulated before 16/12/2026, when they gave it up first',
  })
  searched: number | null;

  @ApiProperty({ description: 'Passengers who left the delayed trip' })
  left: number;

  @ApiProperty({ description: 'Passengers who found another trip' })
  relocated: number;
}

class UnmatchedByReasonResource {
  @ApiProperty({ description: 'A compatible trip was full' })
  no_seats: number;

  @ApiProperty({ description: 'Trips only outside the time window' })
  out_of_window: number;

  @ApiProperty({ description: 'No compatible driver' })
  no_driver: number;
}

class TripStatesResource {
  @ApiProperty()
  finished: number;

  @ApiProperty()
  expired: number;

  @ApiProperty()
  cancelled: number;
}

class DaySummaryResource {
  @ApiProperty({ example: 2334 })
  vehiclesUsed: number;

  @ApiProperty({ example: 2571, description: 'S0 with the same seed' })
  baselineVehiclesUsed: number;

  @ApiProperty({ example: 9.23 })
  vehiclesAvoidedPct: number;

  @ApiProperty({ example: 63.14 })
  requestsCoveredPct: number;

  @ApiProperty({ example: 1.66 })
  averageOccupancy: number;

  @ApiProperty({ example: 1.51 })
  baselineAverageOccupancy: number;

  @ApiProperty({ type: TripStatesResource })
  trips: TripStatesResource;

  @ApiProperty({ type: [Number], description: 'Vehicles by time slot' })
  vehiclesBySlot: number[];
}

// Un día de la simulación diaria (sintético: no son datos de uso real)
export class DailySimulationDayResource {
  @ApiProperty({ enum: ['DailySimulationDay'] })
  '@type': 'DailySimulationDay';

  @ApiProperty({ example: '/api/admin/daily-simulation/days/2026-12-09' })
  href: string;

  @ApiProperty({ example: '2026-12-09', format: 'date' })
  date: string;

  @ApiProperty({ example: 20261209 })
  seed: number;

  @ApiProperty({ enum: DAY_TYPES })
  dayType: DayType;

  @ApiProperty({ enum: DAILY_DAY_STATUSES })
  status: DailyDayStatus;

  @ApiProperty({ type: FactorResource, description: 'Student attendance' })
  attendance: FactorResource;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Inmaculada Concepción',
    description: 'Why a holiday is not simulated',
  })
  note: string | null;

  @ApiProperty({
    example: 'ual-grados-2026-27@2025-12-03+day-factors@2026-12-09',
  })
  calendarVersion: string;

  @ApiProperty({ example: 'S1' })
  scenarioCode: string;

  @ApiProperty({ type: DaySettingsResource })
  settings: DaySettingsResource;

  @ApiProperty({ type: DayWeatherResource, nullable: true })
  weather: DayWeatherResource | null;

  @ApiProperty({ type: DaySummaryResource, nullable: true })
  summary: DaySummaryResource | null;

  @ApiProperty({ type: DelayTallyResource, nullable: true })
  delays: DelayTallyResource | null;

  @ApiProperty({ type: UnmatchedByReasonResource, nullable: true })
  unmatchedByReason: UnmatchedByReasonResource | null;

  @ApiProperty({ type: Number, nullable: true })
  durationMs: number | null;

  @ApiProperty({ description: 'Simulated again (e.g. when AEMET arrived)' })
  isRerun: boolean;
}

export function toDailySimulationDayResource(
  day: DailySimulationDay,
): DailySimulationDayResource {
  const summary = day.summary;
  return {
    '@type': 'DailySimulationDay',
    href: dailyDayHref(day.date),
    date: day.date,
    seed: day.seed,
    dayType: day.dayType,
    status: day.status,
    attendance: day.factors.attendance,
    note: day.factors.note,
    calendarVersion: day.calendarVersion,
    scenarioCode: day.scenarioCode,
    settings: day.settings,
    weather: day.weather,
    summary: summary && {
      vehiclesUsed: summary.vehiclesUsed,
      baselineVehiclesUsed: summary.baselineVehiclesUsed,
      vehiclesAvoidedPct: summary.vehiclesAvoidedPct,
      requestsCoveredPct: summary.requestsCoveredPct,
      averageOccupancy: summary.averageOccupancy,
      baselineAverageOccupancy: summary.baselineAverageOccupancy,
      trips: summary.trips ?? { finished: 0, expired: 0, cancelled: 0 },
      vehiclesBySlot: summary.vehiclesBySlot ?? [],
    },
    delays: day.delays && {
      alerts: day.delays.alerts,
      searched: searchedOf(day.delays),
      left: leftOf(day.delays),
      relocated: day.delays.relocated,
    },
    unmatchedByReason: day.unmatchedByReason,
    durationMs: day.durationMs,
    isRerun: day.isRerun,
  };
}
