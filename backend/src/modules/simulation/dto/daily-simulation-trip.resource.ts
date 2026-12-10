import { ApiProperty } from '@nestjs/swagger';
import {
  DAILY_TRIP_LEGS,
  DAILY_TRIP_OUTCOMES,
  type DailyTripOutcome,
} from '../daily/daily-simulation.types';
import type { Leg } from '../engine/ride-matcher';
import type { DailySimulationTrip } from '../entities/daily-simulation-trip.entity';

// Un viaje de un día simulado. Conductor y pasajeros son agentes del motor,
// nunca usuarios; los minutos se cuentan desde las 0:00
export class DailySimulationTripResource {
  @ApiProperty({ enum: ['DailySimulationTrip'] })
  '@type': 'DailySimulationTrip';

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'd-412', description: 'Synthetic driver agent' })
  driverAgentId: string;

  @ApiProperty({ type: [String], example: ['p-88', 'p-1203'] })
  passengerAgentIds: string[];

  @ApiProperty({ example: 'Roquetas de Mar' })
  originTown: string;

  @ApiProperty({ enum: DAILY_TRIP_LEGS })
  leg: Leg;

  @ApiProperty({ example: 480 })
  plannedDepartureMin: number;

  @ApiProperty({ example: 505 })
  plannedArrivalMin: number;

  @ApiProperty({ example: 0 })
  delayMin: number;

  @ApiProperty({ example: 4 })
  detourMin: number;

  @ApiProperty({ example: 3 })
  offeredSeats: number;

  @ApiProperty({ example: 2 })
  occupiedSeats: number;

  @ApiProperty({ enum: DAILY_TRIP_OUTCOMES })
  outcome: DailyTripOutcome;
}

export function toDailySimulationTripResource(
  trip: DailySimulationTrip,
): DailySimulationTripResource {
  return {
    '@type': 'DailySimulationTrip',
    id: trip.id,
    driverAgentId: trip.driverAgentId,
    passengerAgentIds: trip.passengerAgentIds,
    originTown: trip.originTown,
    leg: trip.leg,
    plannedDepartureMin: trip.plannedDepartureMin,
    plannedArrivalMin: trip.plannedArrivalMin,
    delayMin: trip.delayMin,
    detourMin: trip.detourMin,
    offeredSeats: trip.offeredSeats,
    occupiedSeats: trip.occupiedSeats,
    outcome: trip.outcome,
  };
}
