import { parentPort } from 'node:worker_threads';
import {
  type DailyJob,
  type DailyOutput,
  runDailyJob,
} from '../daily/daily-day';
import { agentReplica } from '../engine/agent-replica';
import type { ReplicaMetrics } from '../simulation-metrics';
import type { SimulationJob } from './simulation-runner';

// Lo que la API pide al hilo: las réplicas de una ejecución o un día de la
// simulación diaria
export type WorkerRequest = SimulationJob | { kind: 'daily'; job: DailyJob };

// Mensajes del hilo de la simulación a la API
export type WorkerMessage =
  | { type: 'replica'; metrics: ReplicaMetrics }
  | { type: 'done' }
  | { type: 'daily'; output: DailyOutput };

function isDailyRequest(
  request: WorkerRequest,
): request is { kind: 'daily'; job: DailyJob } {
  return 'kind' in request && request.kind === 'daily';
}

// Atiende una petición: un día de la simulación diaria o las réplicas
export function handleRequest(
  request: WorkerRequest,
  post: (message: WorkerMessage) => void,
): void {
  if (isDailyRequest(request)) {
    post({ type: 'daily', output: runDailyJob(request.job) });
  } else {
    runJob(request, post);
  }
}

// Ejecuta las réplicas una tras otra y avisa de cada una. Es independiente
// del hilo para probarla sin lanzar ninguno
export function runJob(
  job: SimulationJob,
  post: (message: WorkerMessage) => void,
): void {
  for (let index = 0; index < job.replicas; index += 1) {
    post({ type: 'replica', metrics: agentReplica(job, index) });
  }
  post({ type: 'done' });
}

// Punto de entrada del hilo (WorkerSimulationRunner): recibe un trabajo,
// lo ejecuta y termina. La cancelación la hace la API terminando el hilo
const port = parentPort;
if (port !== null) {
  port.once('message', (request: WorkerRequest) => {
    handleRequest(request, (message) => port.postMessage(message));
  });
}
