import { dayProfileOf } from '../daily/day-profile';
import type { DailyJob, DailyOutput } from '../daily/daily-day';
import type { ScenarioConfig } from '../scenario-config';
import {
  type DailyThread,
  InProcessDailyRunner,
  WorkerDailyRunner,
} from './daily-runner';
import {
  handleRequest,
  type WorkerMessage,
  type WorkerRequest,
} from './simulation-worker';

const BASELINE: ScenarioConfig = {
  code: 'S0',
  name: 'Base',
  users: 200,
  adoptionRate: 0,
  modalSplit: { own_car: 0.4, public_transport: 0.6 },
  timeWindowMin: 15,
  parameters: { staffUsers: 0 },
};

const JOB: DailyJob = {
  profile: dayProfileOf('2026-12-03'),
  scenario: { ...BASELINE, code: 'S1', adoptionRate: 0.5 },
  baseline: BASELINE,
  settings: { delayThresholdMin: 5, maxSeatsPerRequest: 1 },
  weather: null,
  twinSnapshot: null,
};

// Un hilo simulado: guarda lo que recibe y deja lanzar sus eventos
class FakeThread implements DailyThread {
  readonly requests: WorkerRequest[] = [];
  private readonly handlers = new Map<string, (value: never) => void>();

  on(event: string, handler: (value: never) => void): this {
    this.handlers.set(event, handler);
    return this;
  }

  postMessage(request: WorkerRequest): void {
    this.requests.push(request);
  }

  emit(event: 'message', value: WorkerMessage): void;
  emit(event: 'error', value: Error): void;
  emit(event: 'exit', value: number): void;
  emit(event: string, value: unknown): void {
    this.handlers.get(event)?.(value as never);
  }
}

describe('InProcessDailyRunner', () => {
  it('simulates the day in the same process', async () => {
    const output = await new InProcessDailyRunner().runDaily(JOB);

    expect(output.metrics.seed).toBe(20261203);
  });
});

describe('WorkerDailyRunner', () => {
  it('sends the day to a thread and returns its output', async () => {
    const thread = new FakeThread();
    const output = { trips: [] } as unknown as DailyOutput;

    const result = new WorkerDailyRunner(() => thread).runDaily(JOB);
    thread.emit('message', { type: 'daily', output });
    thread.emit('exit', 0);

    await expect(result).resolves.toBe(output);
    expect(thread.requests).toEqual([{ kind: 'daily', job: JOB }]);
  });

  it('fails when the thread ends without the day', async () => {
    const thread = new FakeThread();

    const result = new WorkerDailyRunner(() => thread).runDaily(JOB);
    thread.emit('exit', 1);

    await expect(result).rejects.toThrow('exited with 1');
  });

  it('fails when the thread fails', async () => {
    const thread = new FakeThread();

    const result = new WorkerDailyRunner(() => thread).runDaily(JOB);
    thread.emit('error', new Error('boom'));

    await expect(result).rejects.toThrow('boom');
  });
});

describe('handleRequest', () => {
  it('answers a daily request with the simulated day', () => {
    const messages: WorkerMessage[] = [];

    handleRequest({ kind: 'daily', job: JOB }, (message) =>
      messages.push(message),
    );

    expect(messages.map((message) => message.type)).toEqual(['daily']);
  });

  it('runs the replicas of a simulation job', () => {
    const messages: WorkerMessage[] = [];

    handleRequest(
      {
        runId: 'run-1',
        scenario: JOB.scenario,
        baseline: BASELINE,
        replicas: 1,
        seed: 3,
      },
      (message) => messages.push(message),
    );

    expect(messages.map((message) => message.type)).toEqual([
      'replica',
      'done',
    ]);
  });
});
