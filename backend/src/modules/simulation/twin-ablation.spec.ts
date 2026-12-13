import type { ReplicaMetrics } from './simulation-metrics';
import { describeValues } from './simulation-metrics';
import {
  describeTwinAblation,
  TWIN_ABLATION_COLUMNS,
  twinAblationCells,
  type TwinAblationMetrics,
  twinAblationOf,
} from './twin-ablation';

function dayWith(
  tally: { left: number; relocated: number; stranded: number },
  exposure: { affected: number; waitMin: number },
) {
  return { tally: { alerts: 0, ...tally }, exposure };
}

function ablationWith(
  withTwinRecovery: number,
  withoutTwinRecovery: number,
): TwinAblationMetrics {
  const variant = (recoveryPct: number, waitMinPerAffected: number) => ({
    relocated: 1,
    stranded: 1,
    recoveryPct,
    waitMinPerAffected,
  });
  return {
    affectedPassengers: 10,
    leftPassengers: 3,
    withTwin: variant(withTwinRecovery, 4),
    withoutTwin: variant(withoutTwinRecovery, 6),
  };
}

// Solo cuenta twinAblation: el resto de la réplica no se mira aquí
const replicaWith = (twinAblation: TwinAblationMetrics | null) =>
  ({ twinAblation }) as ReplicaMetrics;

describe('twinAblationOf', () => {
  it('compares the recovery and the wait of both variants', () => {
    const metrics = twinAblationOf(
      dayWith(
        { left: 3, relocated: 2, stranded: 1 },
        { affected: 6, waitMin: 20 },
      ),
      dayWith(
        { left: 3, relocated: 1, stranded: 2 },
        { affected: 6, waitMin: 35 },
      ),
    );

    expect(metrics).toEqual({
      affectedPassengers: 6,
      leftPassengers: 3,
      withTwin: {
        relocated: 2,
        stranded: 1,
        recoveryPct: 66.67,
        waitMinPerAffected: 3.33,
      },
      withoutTwin: {
        relocated: 1,
        stranded: 2,
        recoveryPct: 33.33,
        waitMinPerAffected: 5.83,
      },
    });
  });

  it('counts full recovery and no wait when nobody is affected', () => {
    const nobody = dayWith(
      { left: 0, relocated: 0, stranded: 0 },
      { affected: 0, waitMin: 0 },
    );

    expect(twinAblationOf(nobody, nobody).withoutTwin).toEqual({
      relocated: 0,
      stranded: 0,
      recoveryPct: 100,
      waitMinPerAffected: 0,
    });
  });
});

describe('describeTwinAblation', () => {
  it('tests the recovery gain with alpha = 0.05 and describes the wait saved', () => {
    const replicas = Array.from({ length: 12 }, (_, index) =>
      replicaWith(ablationWith(80 + (index % 3), 60)),
    );

    const stats = describeTwinAblation(replicas, describeValues);

    expect(stats?.recoveryGain).toMatchObject({
      alpha: 0.05,
      replicas: 12,
      meanDifference: 21,
      rejectsNull: true,
    });
    expect(stats?.waitSaved.mean).toBe(2);
    expect(stats?.withTwin.recoveryPct.mean).toBe(81);
    expect(stats?.affectedPassengers.mean).toBe(10);
  });

  it('is null outside S5 or with replicas saved before it was measured', () => {
    expect(describeTwinAblation([], describeValues)).toBeNull();
    expect(
      describeTwinAblation(
        [replicaWith(ablationWith(80, 60)), replicaWith(null)],
        describeValues,
      ),
    ).toBeNull();
  });
});

describe('twinAblationCells', () => {
  it('gives one cell per column, empty when it was not measured', () => {
    expect(twinAblationCells(ablationWith(80, 60))).toEqual([
      '10',
      '3',
      '1',
      '1',
      '80',
      '4',
      '1',
      '1',
      '60',
      '6',
    ]);
    expect(twinAblationCells(null)).toEqual(
      TWIN_ABLATION_COLUMNS.map(() => ''),
    );
  });
});
