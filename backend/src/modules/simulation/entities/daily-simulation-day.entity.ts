import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { numericTransformer } from '../../../shared/database/numeric.transformer';
import type { ReplicaMetrics } from '../simulation-metrics';
import { DAY_TYPES, type DayType } from '../daily/day-profile';
import {
  DAILY_DAY_STATUSES,
  type DailyDayStatus,
  type DayFactors,
  type DaySettings,
  type DayWeather,
  type StoredDelayTally,
  type UnmatchedByReason,
} from '../daily/daily-simulation.types';

// Un día simulado de la simulación diaria (sintético: no son datos de uso
// real). Una fila por fecha, con su perfil, los ajustes y el tiempo con los
// que se simuló y el resumen; sus viajes, en daily_simulation_trips
@Entity('daily_simulation_days')
export class DailySimulationDay {
  @PrimaryColumn({ type: 'date' })
  date: string;

  @Column({ type: 'bigint', transformer: numericTransformer })
  seed: number;

  @Column({
    name: 'day_type',
    type: 'enum',
    enum: DAY_TYPES,
    enumName: 'daily_simulation_day_type',
  })
  dayType: DayType;

  @Column({ type: 'jsonb' })
  factors: DayFactors;

  @Column({ name: 'calendar_version', type: 'varchar', length: 100 })
  calendarVersion: string;

  @Column({ name: 'scenario_code', type: 'varchar', length: 10 })
  scenarioCode: string;

  @Column({ type: 'jsonb' })
  settings: DaySettings;

  @Column({ type: 'jsonb', nullable: true })
  weather: DayWeather | null;

  // La respuesta de AEMET tal cual, para poder rehacer el día sin pedirla
  @Column({ name: 'aemet_raw', type: 'jsonb', nullable: true })
  aemetRaw: object | null;

  @Column({
    type: 'enum',
    enum: DAILY_DAY_STATUSES,
    enumName: 'daily_simulation_day_status',
    default: 'running',
  })
  status: DailyDayStatus;

  @Column({ type: 'jsonb', nullable: true })
  summary: ReplicaMetrics | null;

  @Column({ name: 'unmatched_by_reason', type: 'jsonb', nullable: true })
  unmatchedByReason: UnmatchedByReason | null;

  @Column({ type: 'jsonb', nullable: true })
  delays: StoredDelayTally | null;

  @Column({ name: 'duration_ms', type: 'integer', nullable: true })
  durationMs: number | null;

  // Se rehízo (p. ej. al llegar la clave de AEMET)
  @Column({ name: 'is_rerun', type: 'boolean', default: false })
  isRerun: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
