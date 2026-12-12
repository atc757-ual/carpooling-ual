import type { Scenario } from './entities/scenario.entity';
import { toScenarioPair } from './scenario-config';

function scenarioOf(code: string, overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: code,
    code,
    name: code,
    userCount: 1000,
    adoptionRate: 0.3,
    modalSplit: { own_car: 0.4, public_transport: 0.6 },
    timeWindowMin: 15,
    replicas: 30,
    parameters: {},
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

const S0 = scenarioOf('S0', { adoptionRate: 0 });

describe('toScenarioPair', () => {
  it('gives the baseline the users and the modal split of the scenario', () => {
    const { scenario, baseline } = toScenarioPair(
      scenarioOf('S2', { userCount: 1500, modalSplit: { own_car: 0.5 } }),
      S0,
    );

    expect(scenario.users).toBe(1500);
    expect(baseline.users).toBe(1500);
    expect(baseline.modalSplit).toEqual({ own_car: 0.5 });
  });

  it('keeps the baseline without carpooling', () => {
    const { baseline } = toScenarioPair(scenarioOf('S1'), S0);

    expect(baseline).toMatchObject({ code: 'S0', name: 'S0', adoptionRate: 0 });
  });

  it('gives the baseline the staff of the scenario, not its other parameters', () => {
    const { baseline } = toScenarioPair(
      scenarioOf('S5', {
        parameters: {
          staffUsers: 0,
          staffMorningShare: 0.7,
          cancellationRate: 0.1,
        },
      }),
      S0,
    );

    expect(baseline.parameters).toEqual({
      staffUsers: 0,
      staffMorningShare: 0.7,
    });
  });

  it('drops the staff of the baseline when the scenario uses the default one', () => {
    const { baseline } = toScenarioPair(
      scenarioOf('S1'),
      scenarioOf('S0', { parameters: { staffUsers: 10, twinOffers: 'add' } }),
    );

    expect(baseline.parameters).toEqual({ twinOffers: 'add' });
  });
});
