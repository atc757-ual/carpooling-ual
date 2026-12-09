import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Leg } from '../engine/ride-matcher';
import {
  DAILY_TRIP_LEGS,
  DAILY_TRIP_OUTCOMES,
  type DailyTripOutcome,
} from '../daily/daily-simulation.types';
import { DailySimulationDay } from './daily-simulation-day.entity';

// Un viaje de un día simulado. Conductor y pasajeros son agentes del motor
// (identificadores sintéticos), nunca usuarios de la plataforma. Los minutos
// se cuentan desde las 0:00 del día
@Entity('daily_simulation_trips')
@Index('idx_daily_simulation_trips_date', ['date', 'id'])
export class DailySimulationTrip {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'date' })
  date: string;

  @ManyToOne(() => DailySimulationDay, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'date' })
  day?: DailySimulationDay;

  @Column({ name: 'driver_agent_id', type: 'varchar', length: 40 })
  driverAgentId: string;

  @Column({ name: 'passenger_agent_ids', type: 'text', array: true })
  passengerAgentIds: string[];

  @Column({ name: 'origin_town', type: 'varchar', length: 100 })
  originTown: string;

  @Column({
    type: 'enum',
    enum: DAILY_TRIP_LEGS,
    enumName: 'daily_simulation_trip_leg',
  })
  leg: Leg;

  @Column({ name: 'planned_departure_min', type: 'smallint' })
  plannedDepartureMin: number;

  @Column({ name: 'planned_arrival_min', type: 'smallint' })
  plannedArrivalMin: number;

  @Column({ name: 'delay_min', type: 'smallint', default: 0 })
  delayMin: number;

  @Column({ name: 'detour_min', type: 'smallint', default: 0 })
  detourMin: number;

  @Column({ name: 'offered_seats', type: 'smallint' })
  offeredSeats: number;

  @Column({ name: 'occupied_seats', type: 'smallint' })
  occupiedSeats: number;

  @Column({
    type: 'enum',
    enum: DAILY_TRIP_OUTCOMES,
    enumName: 'daily_simulation_trip_outcome',
  })
  outcome: DailyTripOutcome;
}
