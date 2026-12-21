// Historial de la simulación diaria (GET /api/admin/daily-simulation): días
// sintéticos, no datos de uso real

export type DailyDayType = 'teaching' | 'exams' | 'non_teaching' | 'holiday' | 'weekend';
export type DailyDayStatus = 'running' | 'ok' | 'no_weather' | 'empty' | 'failed';
export type DailyTripOutcome = 'full' | 'partial' | 'empty' | 'cancelled';

export interface DailyFactor {
  value: number;
  source: string | null;
  isAssumption: boolean;
}

export interface DailyWeather {
  precipitationMm: number;
  maxTempC: number | null;
  isRainy: boolean;
}

// Desde el 16/12/2026 el pasajero busca otro viaje sin soltar su plaza y solo
// la deja si lo encuentra; searched es null en los días de antes
export interface DailyDelays {
  alerts: number;
  searched: number | null;
  left: number;
  relocated: number;
}

export interface DailyUnmatched {
  no_seats: number;
  out_of_window: number;
  no_driver: number;
}

export interface DailySummary {
  vehiclesUsed: number;
  baselineVehiclesUsed: number;
  vehiclesAvoidedPct: number;
  requestsCoveredPct: number;
  averageOccupancy: number;
  baselineAverageOccupancy: number;
  trips: { finished: number; expired: number; cancelled: number };
  vehiclesBySlot: number[];
}

export interface DailySimulationDay {
  href: string;
  date: string;
  seed: number;
  dayType: DailyDayType;
  status: DailyDayStatus;
  attendance: DailyFactor;
  note: string | null;
  calendarVersion: string;
  scenarioCode: string;
  settings: { delayThresholdMin: number; maxSeatsPerRequest: number };
  weather: DailyWeather | null;
  summary: DailySummary | null;
  delays: DailyDelays | null;
  unmatchedByReason: DailyUnmatched | null;
  durationMs: number | null;
  isRerun: boolean;
}

export interface DailySimulationTrip {
  id: string;
  driverAgentId: string;
  passengerAgentIds: string[];
  originTown: string;
  leg: 'to-campus' | 'from-campus';
  plannedDepartureMin: number;
  plannedArrivalMin: number;
  delayMin: number;
  detourMin: number;
  offeredSeats: number;
  occupiedSeats: number;
  outcome: DailyTripOutcome;
}

export interface DailyPage<T> {
  items: T[];
  total: number;
}
