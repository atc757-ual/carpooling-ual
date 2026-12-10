import {
  DailySimulationDay,
  DailySimulationTrip,
} from '../../../../core/models/admin-daily-simulation.model';

// Días de ejemplo para los specs de la simulación diaria
export function dayOn(
  date: string,
  overrides: Partial<DailySimulationDay> = {},
): DailySimulationDay {
  return {
    href: `/api/admin/daily-simulation/days/${date}`,
    date,
    seed: Number(date.replaceAll('-', '')),
    dayType: 'teaching',
    status: 'no_weather',
    attendance: { value: 0.9, source: null, isAssumption: true },
    note: null,
    calendarVersion: 'test',
    scenarioCode: 'S1',
    settings: { delayThresholdMin: 5, maxSeatsPerRequest: 1 },
    weather: null,
    summary: {
      vehiclesUsed: 2334,
      baselineVehiclesUsed: 2571,
      vehiclesAvoidedPct: 9.23,
      requestsCoveredPct: 63.14,
      averageOccupancy: 1.66,
      baselineAverageOccupancy: 1.51,
      trips: { finished: 287, expired: 189, cancelled: 0 },
      vehiclesBySlot: [],
    },
    delays: { alerts: 12, left: 4, relocated: 3, stranded: 1 },
    unmatchedByReason: { no_seats: 40, out_of_window: 35, no_driver: 25 },
    durationMs: 4200,
    isRerun: false,
    ...overrides,
  };
}

export const HOLIDAY = dayOn('2026-12-08', {
  dayType: 'holiday',
  status: 'empty',
  note: 'Inmaculada Concepción',
  summary: null,
  delays: null,
  unmatchedByReason: null,
  durationMs: null,
});

export const RAINY_DAY = dayOn('2026-12-09', {
  status: 'ok',
  weather: { precipitationMm: 3.2, maxTempC: 18, isRainy: true },
  isRerun: true,
});

export function tripAt(id: string, plannedDepartureMin = 485): DailySimulationTrip {
  return {
    id,
    driverAgentId: `d-${id}`,
    passengerAgentIds: ['p-1'],
    originTown: 'Níjar',
    leg: 'to-campus',
    plannedDepartureMin,
    plannedArrivalMin: plannedDepartureMin + 20,
    delayMin: 0,
    detourMin: 4,
    offeredSeats: 3,
    occupiedSeats: 1,
    outcome: 'partial',
  };
}
