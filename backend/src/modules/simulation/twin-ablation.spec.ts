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
  tally: { searched: number; relocated: number },
  exposure: { affected: number; waitMin: number; arrivalDelayMin: number },
) {
  return { tally: { alerts: 0, ...tally }, exposure };
}

function ablationWith(
  withTwinRecovery: number,
  withoutTwinRecovery: number,
): TwinAblationMetrics {
  const variant = (recoveryPct: number, minutes: number) => ({
    relocated: 1,
    recoveryPct,
    waitMinPerAffected: minutes,
    arrivalDelayMinPerAffected: minutes + 1,
  });
  return {
    affectedPassengers: 10,
    searchedPassengers: 3,
    withTwin: variant(withTwinRecovery, 4),
    withoutTwin: variant(withoutTwinRecovery, 6),
  };
}

// Solo cuenta twinAblation: el resto de la réplica no se mira aquí
const replicaWith = (twinAblation: unknown) =>
  ({ twinAblation }) as ReplicaMetrics;

// Una réplica guardada antes del 16/12/2026, con la regla anterior
const LEGACY_ABLATION = {
  affectedPassengers: 10,
  leftPassengers: 3,
  withTwin: {
    relocated: 2,
    stranded: 1,
    recoveryPct: 66,
    waitMinPerAffected: 3,
  },
  withoutTwin: {
    relocated: 1,
    stranded: 2,
    recoveryPct: 33,
    waitMinPerAffected: 5,
  },
};

describe('twinAblationOf', () => {
  it('compares the recovery, the wait and the late arrival of both variants', () => {
    const metrics = twinAblationOf(
      dayWith(
        { searched: 3, relocated: 2 },
        { affected: 6, waitMin: 20, arrivalDelayMin: 26 },
      ),
      dayWith(
        { searched: 3, relocated: 1 },
        { affected: 6, waitMin: 35, arrivalDelayMin: 38 },
      ),
    );

    expect(metrics).toEqual({
      affectedPassengers: 6,
      searchedPassengers: 3,
      withTwin: {
        relocated: 2,
        recoveryPct: 66.67,
        waitMinPerAffected: 3.33,
        arrivalDelayMinPerAffected: 4.33,
      },
      withoutTwin: {
        relocated: 1,
        recoveryPct: 33.33,
        waitMinPerAffected: 5.83,
        arrivalDelayMinPerAffected: 6.33,
      },
    });
  });

  it('counts full recovery and no wait when nobody is affected', () => {
    const nobody = dayWith(
      { searched: 0, relocated: 0 },
      { affected: 0, waitMin: 0, arrivalDelayMin: 0 },
    );

    expect(twinAblationOf(nobody, nobody).withoutTwin).toEqual({
      relocated: 0,
      recoveryPct: 100,
      waitMinPerAffected: 0,
      arrivalDelayMinPerAffected: 0,
    });
  });
});

describe('describeTwinAblation', () => {
  it('tests the recovery gain with alpha = 0.05 and describes what it saves', () => {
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
    expect(stats?.arrivalDelaySaved.mean).toBe(2);
    expect(stats?.withTwin.recoveryPct.mean).toBe(81);
    expect(stats?.searchedPassengers.mean).toBe(3);
  });

  it('is null outside S5 or with replicas saved before the current rule', () => {
    expect(describeTwinAblation([], describeValues)).toBeNull();
    expect(
      describeTwinAblation(
        [replicaWith(ablationWith(80, 60)), replicaWith(null)],
        describeValues,
      ),
    ).toBeNull();
    expect(
      describeTwinAblation(
        [replicaWith(ablationWith(80, 60)), replicaWith(LEGACY_ABLATION)],
        describeValues,
      ),
    ).toBeNull();
  });
});

describe('twinAblationCells', () => {
  it('gives one cell per column, empty when not measured with the current rule', () => {
    expect(twinAblationCells(ablationWith(80, 60))).toEqual([
      '10',
      '3',
      '1',
      '80',
      '4',
      '5',
      '1',
      '60',
      '6',
      '7',
    ]);
    const empty = TWIN_ABLATION_COLUMNS.map(() => '');
    expect(twinAblationCells(null)).toEqual(empty);
    expect(
      twinAblationCells(LEGACY_ABLATION as unknown as TwinAblationMetrics),
    ).toEqual(empty);
  });
});
