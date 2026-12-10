import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { DailySimulationDay } from '../entities/daily-simulation-day.entity';
import { DailySimulationTrip } from '../entities/daily-simulation-trip.entity';
import type { UnmatchedByReason } from './daily-simulation.types';

// Minutos por debajo del umbral que cuentan como «casi el umbral»
export const NEAR_THRESHOLD_MIN = 2;

// Lo que necesita una regla de las sugerencias del gemelo de cada día
// simulado: los ajustes con que se simuló, los avisos de retraso, las esperas
// y las solicitudes sin plaza por motivo
export interface DailyDayEvidence {
  date: string;
  delayThresholdMin: number;
  // El margen horario con que se simuló el día
  timeWindowMin: number | null;
  alerts: number;
  left: number;
  stranded: number;
  // Pasajeros de viajes con retraso y, de ellos, los que esperaron casi el
  // umbral sin recibir el aviso
  delayedPassengers: number;
  nearThresholdPassengers: number;
  unmatchedByReason: UnmatchedByReason;
}

interface WaitRow {
  date: string;
  delayed: string | null;
  near: string | null;
}

const SIMULATED = ['ok', 'no_weather'] as const;

// Lo exporta el módulo de simulación para que el gemelo no lea sus tablas
@Injectable()
export class DailyEvidenceService {
  constructor(
    @InjectRepository(DailySimulationDay)
    private readonly daysRepository: Repository<DailySimulationDay>,
    @InjectRepository(DailySimulationTrip)
    private readonly tripsRepository: Repository<DailySimulationTrip>,
  ) {}

  // Los últimos días simulados (sin festivos ni fines de semana), el más
  // reciente primero
  async recentDays(count: number): Promise<DailyDayEvidence[]> {
    const days = await this.daysRepository.find({
      where: { status: In([...SIMULATED]) },
      order: { date: 'DESC' },
      take: count,
    });
    if (days.length === 0) return [];
    const waits = await this.waitsOf(days.map((day) => day.date));
    return days.map((day) => ({
      date: day.date,
      delayThresholdMin: day.settings.delayThresholdMin,
      timeWindowMin: day.settings.timeWindowMin ?? null,
      alerts: day.delays?.alerts ?? 0,
      left: day.delays?.left ?? 0,
      stranded: day.delays?.stranded ?? 0,
      delayedPassengers: waits.get(day.date)?.delayed ?? 0,
      nearThresholdPassengers: waits.get(day.date)?.near ?? 0,
      unmatchedByReason: day.unmatchedByReason ?? {
        no_seats: 0,
        out_of_window: 0,
        no_driver: 0,
      },
    }));
  }

  // Las esperas de cada día en una sola consulta: los pasajeros de viajes con
  // retraso y los que esperaron entre el umbral menos NEAR_THRESHOLD_MIN y el
  // umbral (con el umbral de ese día)
  private async waitsOf(
    dates: string[],
  ): Promise<Map<string, { delayed: number; near: number }>> {
    const rows = await this.tripsRepository
      .createQueryBuilder('trip')
      .innerJoin(DailySimulationDay, 'day', 'day.date = trip.date')
      .select("to_char(trip.date, 'YYYY-MM-DD')", 'date')
      .addSelect(
        'SUM(trip.occupied_seats) FILTER (WHERE trip.delay_min > 0)',
        'delayed',
      )
      .addSelect(
        `SUM(trip.occupied_seats) FILTER (WHERE trip.delay_min > (day.settings->>'delayThresholdMin')::int - :near AND trip.delay_min <= (day.settings->>'delayThresholdMin')::int)`,
        'near',
      )
      .where('trip.date IN (:...dates)', { dates })
      .setParameter('near', NEAR_THRESHOLD_MIN)
      .groupBy('trip.date')
      .getRawMany<WaitRow>();
    return new Map(
      rows.map((row) => [
        row.date,
        { delayed: Number(row.delayed ?? 0), near: Number(row.near ?? 0) },
      ]),
    );
  }
}
