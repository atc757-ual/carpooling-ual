import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, In, Repository } from 'typeorm';
import type { Page, PageRequest } from '../../../shared/pagination/page';
import { SettingsService } from '../../settings/settings.service';
import type { PlatformSettings } from '../../settings/settings.service';
import { DailySimulationDay } from '../entities/daily-simulation-day.entity';
import { DailySimulationTrip } from '../entities/daily-simulation-trip.entity';
import { Scenario } from '../entities/scenario.entity';
import { DailySimulationDayNotFoundError } from '../errors/daily-simulation-day-not-found.error';
import { DAILY_RUNNER, type DailyRunner } from '../runner/daily-runner';
import { type ScenarioConfig, toScenarioConfig } from '../scenario-config';
import { COURSE_LAST_DAY } from './data/calendar-2026-2027';
import { type DayProfile, dayProfileOf } from './day-profile';
import type { DaySettings } from './daily-simulation.types';
import { type DayState, needsRun } from './daily-day-state';
import { datesBetween, yesterdayInMadrid } from './madrid-date';
import { WEATHER_SOURCE, type WeatherSource } from './weather/weather-source';

// Primer día del historial: cuando llegaron los datos de la UAL (el .json del
// wifi); decidido con el autor el 09/12/2026
export const DAILY_START_DATE = '2026-12-02';
// Cada cuánto mira si falta algún día
export const DAILY_CHECK_MS = 60 * 60 * 1000;
const BASELINE_CODE = 'S0';
const TRIPS_PER_INSERT = 500;

export type DaysSimulatedListener = () => Promise<void>;

// Los ajustes reales con los que se simula el día; el margen, solo si la
// simulación diaria tiene uno propio (0: el del escenario)
function daySettingsOf(settings: PlatformSettings): DaySettings {
  const { delayThresholdMin, maxSeatsPerRequest } = settings;
  const timeWindowMin = settings.dailySimulationTimeWindowMin;
  return timeWindowMin > 0
    ? { delayThresholdMin, maxSeatsPerRequest, timeWindowMin }
    : { delayThresholdMin, maxSeatsPerRequest };
}

// Simulación diaria (sintética, no son datos de uso real): con el interruptor
// encendido, simula cada fecha que falte desde DAILY_START_DATE hasta ayer
// (hora de Madrid), ninguna dos veces, al arrancar y cada hora. No toca la
// plataforma: solo sus tablas y los ajustes, que lee
@Injectable()
export class DailySimulationService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(DailySimulationService.name);
  private isFilling = false;
  private timer: NodeJS.Timeout | null = null;
  private readonly daysSimulatedListeners: DaysSimulatedListener[] = [];

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(DailySimulationDay)
    private readonly daysRepository: Repository<DailySimulationDay>,
    @InjectRepository(DailySimulationTrip)
    private readonly tripsRepository: Repository<DailySimulationTrip>,
    @InjectRepository(Scenario)
    private readonly scenariosRepository: Repository<Scenario>,
    private readonly settingsService: SettingsService,
    @Inject(DAILY_RUNNER) private readonly runner: DailyRunner,
    @Inject(WEATHER_SOURCE) private readonly weatherSource: WeatherSource,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.fillSafely(), DAILY_CHECK_MS);
    this.timer.unref();
    void this.fillSafely();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }

  // Devuelve cuántos días ha hecho; si ya hay una pasada en curso, ninguno
  async runMissingDays(now: Date = new Date()): Promise<number> {
    if (this.isFilling) return 0;
    this.isFilling = true;
    const done = await this.fill(now).finally(() => {
      this.isFilling = false;
    });
    if (done > 0) {
      await this.notifyDaysSimulated();
    }
    return done;
  }

  // Patrón observador: quien necesita reaccionar a los días nuevos (las
  // sugerencias del gemelo) se apunta sin que este módulo lo conozca
  onDaysSimulated(listener: DaysSimulatedListener): void {
    this.daysSimulatedListeners.push(listener);
  }

  // A la vez (no dependen unos de otros); uno que falla no deshace los días
  // ya guardados ni impide avisar a los demás
  private async notifyDaysSimulated(): Promise<void> {
    const results = await Promise.allSettled(
      this.daysSimulatedListeners.map((listener) => listener()),
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        this.logger.error('A daily simulation listener failed', result.reason);
      }
    }
  }

  async clearHistory(): Promise<void> {
    await this.daysRepository.deleteAll();
  }

  // Los días, el más reciente primero
  async listDays(page: PageRequest): Promise<Page<DailySimulationDay>> {
    const [items, total] = await this.daysRepository.findAndCount({
      order: { date: 'DESC' },
      skip: page.offset,
      take: page.limit,
    });
    return { items, total };
  }

  async getDay(date: string): Promise<DailySimulationDay> {
    const day = await this.daysRepository.findOneBy({ date });
    if (day === null) {
      throw new DailySimulationDayNotFoundError(date);
    }
    return day;
  }

  // Los viajes de un día por hora de salida
  async listTrips(
    date: string,
    page: PageRequest,
  ): Promise<Page<DailySimulationTrip>> {
    await this.getDay(date);
    const [items, total] = await this.tripsRepository.findAndCount({
      where: { date },
      order: { plannedDepartureMin: 'ASC', id: 'ASC' },
      skip: page.offset,
      take: page.limit,
    });
    return { items, total };
  }

  private async fillSafely(): Promise<void> {
    try {
      await this.runMissingDays();
    } catch (error: unknown) {
      this.logger.error(
        'Daily simulation could not fill the missing days',
        error,
      );
    }
  }

  private async fill(now: Date): Promise<number> {
    const yesterday = yesterdayInMadrid(now);
    const last = yesterday < COURSE_LAST_DAY ? yesterday : COURSE_LAST_DAY;
    const dates = datesBetween(DAILY_START_DATE, last);
    if (dates.length === 0) return 0;
    const existing = await this.daysRepository.find({
      select: { date: true, status: true, updatedAt: true },
      where: { date: Between(DAILY_START_DATE, last) },
    });
    const byDate = new Map(existing.map((day) => [day.date, day]));
    const canFetchWeather = this.weatherSource.isAvailable;
    const pending = dates.filter((date) =>
      needsRun(byDate.get(date), { now, canFetchWeather }),
    );
    return this.runInOrder(pending, { byDate, done: 0 });
  }

  // Los días van uno tras otro (cada uno ocupa el hilo de la simulación). Se
  // mira el interruptor antes de cada día: apagarlo termina el día en curso y
  // para. Devuelve cuántos días ha hecho
  private async runInOrder(
    dates: string[],
    { byDate, done }: { byDate: ReadonlyMap<string, DayState>; done: number },
  ): Promise<number> {
    const [date, ...rest] = dates;
    if (date === undefined) return done;
    const settings = await this.settingsService.get();
    if (!settings.dailySimulation) return done;
    // Un día sin tiempo que se repite queda marcado como rehecho
    const isRerun = byDate.get(date)?.status === 'no_weather';
    await this.runDay(dayProfileOf(date), { settings, isRerun });
    return this.runInOrder(rest, { byDate, done: done + 1 });
  }

  private async runDay(
    profile: DayProfile,
    { settings, isRerun }: { settings: PlatformSettings; isRerun: boolean },
  ): Promise<void> {
    const { date } = profile;
    await this.daysRepository.upsert(
      {
        date,
        seed: profile.seed,
        dayType: profile.dayType,
        factors: { attendance: profile.attendance, note: profile.note },
        calendarVersion: profile.calendarVersion,
        scenarioCode: settings.dailySimulationScenario,
        settings: daySettingsOf(settings),
        status: profile.isSimulated ? 'running' : 'empty',
        summary: null,
        unmatchedByReason: null,
        delays: null,
        durationMs: null,
        isRerun,
        // Para ver si se quedó a medias (STALE_RUNNING_MS)
        updatedAt: new Date(),
      },
      ['date'],
    );
    if (profile.isSimulated) {
      await this.simulate(profile, settings);
    }
  }

  private async simulate(
    profile: DayProfile,
    settings: PlatformSettings,
  ): Promise<void> {
    const { date } = profile;
    const startedAt = Date.now();
    try {
      const { scenario, baseline } = await this.scenariosOf(
        settings.dailySimulationScenario,
      );
      // Sin clave, sin dato o si AEMET falla: el día queda sin tiempo
      const observed = await this.weatherSource.getDay(date);
      // El margen de la simulación diaria, si lo hay (S0 no lo usa); se
      // guarda con el día el que se usó
      const own = daySettingsOf(settings);
      const daySettings = {
        ...own,
        timeWindowMin: own.timeWindowMin ?? scenario.timeWindowMin,
      };
      const output = await this.runner.runDaily({
        profile,
        scenario: { ...scenario, timeWindowMin: daySettings.timeWindowMin },
        baseline,
        settings: daySettings,
        weather: observed?.weather ?? null,
        // Los días simulados ya han pasado: una copia del gemelo de ahora no
        // es la de ese día
        twinSnapshot: null,
      });
      await this.dataSource.transaction(async (manager) => {
        await manager.delete(DailySimulationTrip, { date });
        // En tandas: un día puede tener miles de viajes
        await manager.save(
          DailySimulationTrip,
          output.trips.map((trip) =>
            manager.create(DailySimulationTrip, { ...trip, date }),
          ),
          { chunk: TRIPS_PER_INSERT },
        );
        await manager.update(DailySimulationDay, date, {
          status: observed === null ? 'no_weather' : 'ok',
          settings: daySettings,
          weather: observed?.weather ?? null,
          aemetRaw: observed?.raw ?? null,
          summary: output.metrics,
          unmatchedByReason: output.unmatchedByReason,
          delays: output.delays,
          durationMs: Date.now() - startedAt,
        });
      });
    } catch (error: unknown) {
      this.logger.error(`Daily simulation of ${date} failed`, error);
      await this.daysRepository.update(date, {
        status: 'failed',
        durationMs: Date.now() - startedAt,
      });
    }
  }

  private async scenariosOf(
    code: string,
  ): Promise<{ scenario: ScenarioConfig; baseline: ScenarioConfig }> {
    const rows = await this.scenariosRepository.findBy({
      code: In([code, BASELINE_CODE]),
    });
    const scenario = rows.find((row) => row.code === code);
    const baseline = rows.find((row) => row.code === BASELINE_CODE);
    if (scenario === undefined || baseline === undefined) {
      throw new Error(`Scenario ${code} or ${BASELINE_CODE} not found`);
    }
    return {
      scenario: toScenarioConfig(scenario),
      baseline: toScenarioConfig(baseline),
    };
  }
}
