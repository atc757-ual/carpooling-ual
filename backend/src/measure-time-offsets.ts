import { parseArgs } from 'node:util';
import dataSource from './database/data-source';
import { Scenario } from './modules/simulation/entities/scenario.entity';
import { toScenarioConfig } from './modules/simulation/scenario-config';
import { simulateDay } from './modules/simulation/engine/agent-replica';
import {
  emptyTimeOffsetTally,
  type TimeOffsetTally,
} from './modules/simulation/engine/day-options';
import { createDayRandom } from './modules/simulation/engine/population';
import type { Leg } from './modules/simulation/engine/ride-matcher';

// npm run measure:time-offsets -- --scenario=S1 --seed=20261201 --replicas=30
// Solo mide, no guarda nada: de los pasajeros emparejados, cuántos llegan
// (ida) o salen (vuelta) antes, a la hora o después de la hora deseada, con
// las mismas semillas que las réplicas. Sirve para explicar en la discusión
// la diferencia entre S1 (ventana simétrica) y S6 (el intervalo de la app).
// Sin la copia del gemelo vivo, como un escenario sin viajes reales
const USAGE =
  'Uso: npm run measure:time-offsets -- --scenario=S1 [--seed=20261201] [--replicas=30]';
const DEFAULT_SEED = 20261201;
const DEFAULT_REPLICAS = 30;
const LEGS: readonly Leg[] = ['to-campus', 'from-campus'];

async function measure(): Promise<void> {
  const { values } = parseArgs({
    options: {
      scenario: { type: 'string' },
      seed: { type: 'string' },
      replicas: { type: 'string' },
    },
  });
  if (!values.scenario) {
    fail(USAGE);
    return;
  }
  const seed = values.seed ? Number(values.seed) : DEFAULT_SEED;
  const replicas = values.replicas ? Number(values.replicas) : DEFAULT_REPLICAS;
  if (!Number.isInteger(seed) || !Number.isInteger(replicas) || replicas < 1) {
    fail(USAGE);
    return;
  }

  await dataSource.initialize();
  try {
    const scenario = await dataSource
      .getRepository(Scenario)
      .findOneBy({ code: values.scenario });
    if (scenario === null) {
      fail(`No existe el escenario ${values.scenario}`);
      return;
    }
    const config = toScenarioConfig(scenario);
    const totals: Record<Leg, TimeOffsetTally> = {
      'to-campus': emptyTimeOffsetTally(),
      'from-campus': emptyTimeOffsetTally(),
    };
    for (let index = 0; index < replicas; index += 1) {
      const timeOffsets: Record<Leg, TimeOffsetTally> = {
        'to-campus': emptyTimeOffsetTally(),
        'from-campus': emptyTimeOffsetTally(),
      };
      simulateDay(config, createDayRandom(seed + index), null, { timeOffsets });
      for (const leg of LEGS) {
        totals[leg].before += timeOffsets[leg].before;
        totals[leg].onTime += timeOffsets[leg].onTime;
        totals[leg].after += timeOffsets[leg].after;
      }
    }
    process.stdout.write(
      `${config.code} (${config.name}), semillas ${seed}-${seed + replicas - 1}\n`,
    );
    for (const leg of LEGS) {
      process.stdout.write(`${describe(leg, totals[leg])}\n`);
    }
  } finally {
    await dataSource.destroy();
  }
}

function describe(leg: Leg, tally: TimeOffsetTally): string {
  const total = tally.before + tally.onTime + tally.after;
  const pct = (count: number): string =>
    total === 0 ? '0,0' : ((100 * count) / total).toFixed(1).replace('.', ',');
  const label = leg === 'to-campus' ? 'Ida (llegada)' : 'Vuelta (salida)';
  return (
    `${label}: ${total} emparejados; antes ${tally.before} (${pct(tally.before)} %), ` +
    `a la hora ${tally.onTime} (${pct(tally.onTime)} %), ` +
    `después ${tally.after} (${pct(tally.after)} %)`
  );
}

function fail(message: string): void {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

void measure();
