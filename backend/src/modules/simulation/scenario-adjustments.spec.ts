import { applyAdjustments, effectiveAdjustments } from './scenario-adjustments';
import type { ScenarioConfig, ScenarioPair } from './scenario-config';

const S0: ScenarioConfig = {
  code: 'S0',
  name: 'Base',
  users: 1000,
  adoptionRate: 0,
  modalSplit: { own_car: 0.4, public_transport: 0.6 },
  timeWindowMin: 15,
  parameters: {},
};

function pairOf(overrides: Partial<ScenarioConfig> = {}): ScenarioPair {
  return {
    scenario: { ...S0, code: 'S1', adoptionRate: 0.3, ...overrides },
    baseline: S0,
  };
}

describe('applyAdjustments', () => {
  it('changes the population of the scenario and the baseline', () => {
    const { scenario, baseline } = applyAdjustments(pairOf(), {
      users: 2000,
      ownCarShare: 0.5,
    });

    const population = {
      users: 2000,
      modalSplit: { own_car: 0.5, public_transport: 0.5 },
    };
    expect(scenario).toMatchObject(population);
    expect(baseline).toMatchObject(population);
  });

  it('changes the carpooling of the scenario only', () => {
    const { scenario, baseline } = applyAdjustments(pairOf(), {
      adoptionRate: 0.5,
      timeWindowMin: 30,
      vehicleCapacity: 5,
      cancellationRate: 0.2,
    });

    expect(scenario).toMatchObject({
      adoptionRate: 0.5,
      timeWindowMin: 30,
      parameters: { vehicleCapacities: [5], cancellationRate: 0.2 },
    });
    expect(baseline).toEqual(S0);
  });

  it('replaces the range of time windows of S3 with the fixed one', () => {
    const { scenario } = applyAdjustments(
      pairOf({
        parameters: { timeWindowRangeMin: [5, 60], twinOffers: 'add' },
      }),
      { timeWindowMin: 20 },
    );

    expect(scenario.timeWindowMin).toBe(20);
    expect(scenario.parameters).toEqual({ twinOffers: 'add' });
  });

  it('does not touch the configurations it receives', () => {
    const pair = pairOf();
    const before = structuredClone(pair);

    applyAdjustments(pair, { users: 5000, cancellationRate: 0.1 });

    expect(pair).toEqual(before);
  });
});

describe('effectiveAdjustments', () => {
  it('is null without adjustments', () => {
    expect(effectiveAdjustments(pairOf().scenario, undefined)).toBeNull();
    expect(effectiveAdjustments(pairOf().scenario, {})).toBeNull();
  });

  it('is null when every value is the one of the scenario', () => {
    expect(
      effectiveAdjustments(pairOf().scenario, {
        users: 1000,
        ownCarShare: 0.4,
        adoptionRate: 0.3,
        timeWindowMin: 15,
        vehicleCapacity: 4,
        cancellationRate: 0,
      }),
    ).toBeNull();
  });

  it('keeps only the values that change something', () => {
    expect(
      effectiveAdjustments(pairOf().scenario, {
        users: 1000,
        adoptionRate: 0.5,
      }),
    ).toEqual({ adoptionRate: 0.5 });
  });

  it('keeps a fixed value where the scenario draws it at random', () => {
    const { scenario } = pairOf({
      parameters: {
        timeWindowRangeMin: [5, 60],
        vehicleCapacities: [2, 3, 4, 6],
      },
    });

    expect(
      effectiveAdjustments(scenario, { timeWindowMin: 15, vehicleCapacity: 4 }),
    ).toEqual({ timeWindowMin: 15, vehicleCapacity: 4 });
  });
});
