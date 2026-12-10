import type { SystemTwinSnapshot } from '../../digital-twin/model/twin-snapshot';
import { replicaMetricsOf, simulateDay } from '../engine/agent-replica';
import { type DelayTally, emptyDelayTally, LEAVE_RATE } from '../engine/delays';
import { createRandom } from '../engine/population';
import type { SimulatedTripRecord } from '../engine/trip-log';
import {
  emptyUnmatchedByReason,
  type UnmatchedByReason,
} from '../engine/unmatched-reasons';
import type { ScenarioConfig } from '../scenario-config';
import type { ReplicaMetrics } from '../simulation-metrics';
import { applyDayProfile, type DayProfile } from './day-profile';
import type { DaySettings, DayWeather } from './daily-simulation.types';
import { applyRainShift } from './weather/rain-shift';

// Los retrasos usan su propio azar (la semilla del día cambiada), para no
// mover las extracciones de la población
const DELAY_SEED_MASK = 0x5eed;

// Un día de la simulación diaria: su perfil, el escenario y su base (S0), los
// ajustes reales de la plataforma, el tiempo y la copia del gemelo vivo
export interface DailyJob {
  profile: DayProfile;
  scenario: ScenarioConfig;
  baseline: ScenarioConfig;
  settings: DaySettings;
  weather: DayWeather | null;
  twinSnapshot: SystemTwinSnapshot | null;
}

export interface DailyOutput {
  metrics: ReplicaMetrics;
  trips: SimulatedTripRecord[];
  delays: DelayTally;
  unmatchedByReason: UnmatchedByReason;
}

// Puro: la misma fecha da siempre lo mismo. El escenario lleva los retrasos
// y el registro; la base, con la misma semilla y la misma asistencia, da los
// vehículos de partida
export function runDailyJob(job: DailyJob): DailyOutput {
  const { profile, settings, twinSnapshot } = job;
  // La lluvia cambia el reparto modal del escenario y de su base
  const scenario = applyRainShift(
    applyDayProfile(job.scenario, profile),
    job.weather,
  );
  const baseline = applyRainShift(
    applyDayProfile(job.baseline, profile),
    job.weather,
  );
  const trips: SimulatedTripRecord[] = [];
  const unmatchedByReason = emptyUnmatchedByReason();
  const day = simulateDay(scenario, createRandom(profile.seed), twinSnapshot, {
    tripLog: trips,
    unmatchedByReason,
    delays: {
      settings: {
        thresholdMin: settings.delayThresholdMin,
        isRainy: job.weather?.isRainy ?? false,
        leaveRate: LEAVE_RATE,
      },
      random: createRandom(profile.seed ^ DELAY_SEED_MASK),
    },
  });
  const base = simulateDay(baseline, createRandom(profile.seed), twinSnapshot);
  return {
    metrics: replicaMetricsOf(day, base, {
      replica: 1,
      seed: profile.seed,
      scenario,
    }),
    trips,
    delays: day.delays ?? emptyDelayTally(),
    unmatchedByReason,
  };
}
