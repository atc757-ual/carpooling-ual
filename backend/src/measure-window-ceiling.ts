import { parseArgs } from 'node:util';
import dataSource from './database/data-source';
import { Scenario } from './modules/simulation/entities/scenario.entity';
import { toScenarioConfig } from './modules/simulation/scenario-config';
import { agentReplica } from './modules/simulation/engine/agent-replica';

// npm run measure:window-ceiling -- --scenario=S1 --window=1440 [--adoption=0.3] [--seed=20261201] [--replicas=30]
// Solo mide, no guarda nada: el escenario con otra ventana horaria (en
// minutos; 1440, todo el día, da la cota superior: nadie se queda sin viaje
// por la hora), frente a S0 con las mismas semillas que las réplicas. Sirve
// para saber si alguna ventana llega al criterio con la adopción del
// escenario. El panel no deja pasar de 60 min porque no hay fuente para más:
// esto es una cota, no un supuesto. Sin la copia del gemelo vivo
const USAGE =
  'Uso: npm run measure:window-ceiling -- --scenario=S1 --window=1440 [--adoption=0.3] [--seed=20261201] [--replicas=30]';
const DEFAULT_SEED = 20261201;
const DEFAULT_REPLICAS = 30;

async function measure(): Promise<void> {
  const { values } = parseArgs({
    options: {
      scenario: { type: 'string' },
      window: { type: 'string' },
      adoption: { type: 'string' },
      seed: { type: 'string' },
      replicas: { type: 'string' },
    },
  });
  const windowMin = Number(values.window);
  const adoption =
    values.adoption === undefined ? null : Number(values.adoption);
  const seed = values.seed ? Number(values.seed) : DEFAULT_SEED;
  const replicas = values.replicas ? Number(values.replicas) : DEFAULT_REPLICAS;
  if (
    !values.scenario ||
    !Number.isInteger(windowMin) ||
    windowMin < 0 ||
    !Number.isInteger(seed) ||
    !Number.isInteger(replicas) ||
    replicas < 1 ||
    (adoption !== null && !(adoption > 0 && adoption <= 1))
  ) {
    fail(USAGE);
    return;
  }

  await dataSource.initialize();
  try {
    const repository = dataSource.getRepository(Scenario);
    const [scenario, baseline] = await Promise.all([
      repository.findOneBy({ code: values.scenario }),
      repository.findOneBy({ code: 'S0' }),
    ]);
    if (scenario === null || baseline === null) {
      fail(`No existe el escenario ${values.scenario} o S0`);
      return;
    }
    const config = toScenarioConfig(scenario);
    const parameters = { ...config.parameters };
    // Una ventana fija manda sobre el rango por persona de S3
    delete parameters.timeWindowRangeMin;
    const job = {
      runId: 'measure-window-ceiling',
      scenario: {
        ...config,
        timeWindowMin: windowMin,
        adoptionRate: adoption ?? config.adoptionRate,
        parameters,
      },
      baseline: toScenarioConfig(baseline),
      replicas,
      seed,
      twinSnapshot: null,
    };
    const avoided: number[] = [];
    const covered: number[] = [];
    for (let index = 0; index < replicas; index += 1) {
      const metrics = agentReplica(job, index);
      avoided.push(metrics.vehiclesAvoidedPct);
      covered.push(metrics.requestsCoveredPct);
    }
    const side =
      parameters.oneSidedWindow === true ? 'de un solo lado' : 'simétrica';
    process.stdout.write(
      `${config.code} con ventana de ${windowMin} min (${side}) y adopción ${format(100 * job.scenario.adoptionRate)} %, semillas ${seed}-${seed + replicas - 1}\n` +
        `Vehículos evitados: ${format(mean(avoided))} % (σ ${format(deviation(avoided))})\n` +
        `Solicitudes cubiertas: ${format(mean(covered))} %\n`,
    );
  } finally {
    await dataSource.destroy();
  }
}

function mean(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

// Desviación típica muestral, como la del panel
function deviation(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const average = mean(values);
  const squares = values.reduce(
    (total, value) => total + (value - average) ** 2,
    0,
  );
  return Math.sqrt(squares / (values.length - 1));
}

function format(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

function fail(message: string): void {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

void measure();
