import { Worker } from 'node:worker_threads';
import {
  type DailyJob,
  type DailyOutput,
  runDailyJob,
} from '../daily/daily-day';
import type { WorkerMessage, WorkerRequest } from './simulation-worker';
import { WORKER_FILE } from './worker-simulation-runner';

// Ejecuta un día de la simulación diaria fuera de la API (RNF-03): en el hilo
// de la simulación si está compilado o, en los tests, en el propio proceso
export const DAILY_RUNNER = Symbol('DAILY_RUNNER');

export interface DailyRunner {
  runDaily(job: DailyJob): Promise<DailyOutput>;
}

// Lo que necesita de un hilo (un Worker de Node, o uno simulado en los tests)
export interface DailyThread {
  on(event: 'message', handler: (message: WorkerMessage) => void): unknown;
  on(event: 'error', handler: (error: Error) => void): unknown;
  on(event: 'exit', handler: (code: number) => void): unknown;
  postMessage(request: WorkerRequest): void;
}

export class InProcessDailyRunner implements DailyRunner {
  runDaily(job: DailyJob): Promise<DailyOutput> {
    return Promise.resolve().then(() => runDailyJob(job));
  }
}

// Un hilo por día: lo simula, devuelve el resultado y termina
export class WorkerDailyRunner implements DailyRunner {
  constructor(
    private readonly createThread: () => DailyThread = () =>
      new Worker(WORKER_FILE),
  ) {}

  runDaily(job: DailyJob): Promise<DailyOutput> {
    return new Promise((resolve, reject) => {
      const thread = this.createThread();
      let isDone = false;
      thread.on('message', (message) => {
        if (message.type === 'daily') {
          isDone = true;
          resolve(message.output);
        }
      });
      thread.on('error', reject);
      thread.on('exit', (code) => {
        if (!isDone) {
          reject(new Error(`Daily simulation thread exited with ${code}`));
        }
      });
      thread.postMessage({ kind: 'daily', job });
    });
  }
}
