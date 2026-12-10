import { existsSync } from 'node:fs';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule } from '../../events/events.module';
import { DigitalTwinModule } from '../digital-twin/digital-twin.module';
import { SettingsModule } from '../settings/settings.module';
import { DailySimulationController } from './daily-simulation.controller';
import { DailyEvidenceService } from './daily/daily-evidence.service';
import { DailySimulationService } from './daily/daily-simulation.service';
import { AemetWeatherSource } from './daily/weather/aemet-weather-source';
import { WEATHER_SOURCE } from './daily/weather/weather-source';
import { DailySimulationDay } from './entities/daily-simulation-day.entity';
import { DailySimulationTrip } from './entities/daily-simulation-trip.entity';
import { Scenario } from './entities/scenario.entity';
import { SimulationResult } from './entities/simulation-result.entity';
import { SimulationRun } from './entities/simulation-run.entity';
import { agentReplica } from './engine/agent-replica';
import { FakeSimulationRunner } from './runner/fake-simulation-runner';
import {
  DAILY_RUNNER,
  InProcessDailyRunner,
  WorkerDailyRunner,
} from './runner/daily-runner';
import { SIMULATION_RUNNER } from './runner/simulation-runner';
import {
  WORKER_FILE,
  WorkerSimulationRunner,
} from './runner/worker-simulation-runner';
import { SimulationSweepsController } from './simulation-sweeps.controller';
import { SimulationSweepsService } from './simulation-sweeps.service';
import { SimulationsController } from './simulations.controller';
import { SimulationsService } from './simulations.service';

// Simulación de escenarios (RF-15 a RF-18). Hoy con el motor falso; el worker
// real (motor de agentes y gemelo por réplica) se conectará en SIMULATION_RUNNER
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Scenario,
      SimulationRun,
      SimulationResult,
      DailySimulationDay,
      DailySimulationTrip,
    ]),
    EventsModule,
    DigitalTwinModule,
    SettingsModule,
  ],
  controllers: [
    SimulationsController,
    SimulationSweepsController,
    DailySimulationController,
  ],
  providers: [
    SimulationsService,
    SimulationSweepsService,
    DailySimulationService,
    DailyEvidenceService,
    {
      provide: SIMULATION_RUNNER,
      // En un hilo aparte si está compilado (dist/); si no (tests con
      // TypeScript), el mismo motor de agentes en el propio proceso
      useFactory: () =>
        existsSync(WORKER_FILE)
          ? new WorkerSimulationRunner()
          : new FakeSimulationRunner(0, agentReplica),
    },
    {
      provide: WEATHER_SOURCE,
      // Sin AEMET_API_KEY, los días se simulan sin tiempo
      useFactory: (config: ConfigService) =>
        new AemetWeatherSource(
          config.get<string | null>('aemetApiKey') ?? null,
        ),
      inject: [ConfigService],
    },
    {
      provide: DAILY_RUNNER,
      useFactory: () =>
        existsSync(WORKER_FILE)
          ? new WorkerDailyRunner()
          : new InProcessDailyRunner(),
    },
  ],
  // Para las sugerencias del gemelo: los días simulados y el aviso de los
  // nuevos, sin que lean las tablas de la simulación
  exports: [DailySimulationService, DailyEvidenceService],
})
export class SimulationModule {}
