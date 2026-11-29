import { rewardVerdict, type ReplicaOutcome } from './reward-filter';

// Diez réplicas con el valor actual: 40 vehículos y el 75 % cubierto
const CURRENT: ReplicaOutcome[] = Array.from({ length: 10 }, (_, index) => ({
  seed: 100 + index,
  vehicles: 40,
  requestsCoveredPct: 75,
}));

function proposed(
  vehicles: (index: number) => number,
  requestsCoveredPct = 74,
): ReplicaOutcome[] {
  return CURRENT.map(({ seed }, index) => ({
    seed,
    vehicles: vehicles(index),
    requestsCoveredPct,
  }));
}

describe('rewardVerdict', () => {
  it('recommends a value that saves vehicles with the same seeds and keeps the coverage', () => {
    // 2 o 3 vehículos menos en cada réplica
    const verdict = rewardVerdict(
      CURRENT,
      proposed((index) => 38 - (index % 2)),
    );

    expect(verdict).toEqual({
      isAccepted: true,
      reason: 'better',
      replicas: 10,
      vehiclesSavedMean: 2.5,
      requestsCoveredPct: 74,
    });
  });

  it('does not recommend a value that is not clearly better', () => {
    // Unas réplicas con uno menos y otras con uno más
    const verdict = rewardVerdict(
      CURRENT,
      proposed((index) => (index % 2 === 0 ? 39 : 41)),
    );

    expect(verdict).toMatchObject({
      isAccepted: false,
      reason: 'not_significant',
    });
  });

  it('does not recommend saving vehicles by leaving requests uncovered', () => {
    const verdict = rewardVerdict(
      CURRENT,
      proposed((index) => 36 - (index % 2), 65),
    );

    expect(verdict).toMatchObject({
      isAccepted: false,
      reason: 'coverage_below_criterion',
      requestsCoveredPct: 65,
    });
  });

  it('only pairs replicas with the same seed', () => {
    const otherSeeds = proposed(() => 30).map((outcome) => ({
      ...outcome,
      seed: outcome.seed + 1000,
    }));

    expect(rewardVerdict(CURRENT, otherSeeds)).toMatchObject({
      isAccepted: false,
      reason: 'not_enough_replicas',
      replicas: 0,
      requestsCoveredPct: 0,
    });
  });
});
