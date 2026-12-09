import type { Leg } from '../engine/ride-matcher';
import type { Factor } from './data/day-factors';

// Estado de un día simulado. running mientras se simula; ok con el tiempo de
// AEMET y no_weather sin él (sin clave o sin dato); empty en festivos y fines
// de semana (no se simulan); failed si la simulación falló (se repite)
export const DAILY_DAY_STATUSES = [
  'running',
  'ok',
  'no_weather',
  'empty',
  'failed',
] as const;
export type DailyDayStatus = (typeof DAILY_DAY_STATUSES)[number];

export const DAILY_TRIP_LEGS = [
  'to-campus',
  'from-campus',
] as const satisfies readonly Leg[];

// Cómo acabó un viaje simulado: lleno, con plazas libres, sin pasajeros o
// cancelado por el conductor
export const DAILY_TRIP_OUTCOMES = [
  'full',
  'partial',
  'empty',
  'cancelled',
] as const;
export type DailyTripOutcome = (typeof DAILY_TRIP_OUTCOMES)[number];

// Por qué una solicitud se quedó sin plaza
export type UnmatchedReason = 'no_driver' | 'no_seats' | 'out_of_window';
export type UnmatchedByReason = Record<UnmatchedReason, number>;

// Lo que se aplicó al día: la asistencia (con su fuente o su marca de
// supuesto) y el motivo de un festivo
export interface DayFactors {
  attendance: Factor;
  note: string | null;
}

// Los ajustes reales de la plataforma con los que se simuló el día
export interface DaySettings {
  delayThresholdMin: number;
  maxSeatsPerRequest: number;
}

// El tiempo observado del día (AEMET); lluvia con 1 mm o más
export interface DayWeather {
  precipitationMm: number;
  maxTempC: number | null;
  isRainy: boolean;
}

// Avisos de retraso del día: cuántos, cuántos pasajeros dejaron el viaje y
// de ellos cuántos encontraron otro o se quedaron sin plaza
export interface DelayTally {
  alerts: number;
  left: number;
  relocated: number;
  stranded: number;
}
