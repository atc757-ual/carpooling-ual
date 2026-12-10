import type { ScenarioConfig } from '../../scenario-config';
import { applyRainShift, RAIN_SHIFT } from './rain-shift';

const S1: ScenarioConfig = {
  code: 'S1',
  name: 'S1',
  users: 1000,
  adoptionRate: 0.3,
  modalSplit: { own_car: 0.36, public_transport: 0.6, other: 0.04 },
  timeWindowMin: 15,
  parameters: {},
};
const RAINY = { precipitationMm: 3.2, maxTempC: 18, isRainy: true };
const DRY = { precipitationMm: 0.2, maxTempC: 22, isRainy: false };

describe('applyRainShift', () => {
  it('moves part of the other modes to car and bus when it rains', () => {
    const { modalSplit } = applyRainShift(S1, RAINY);

    expect(modalSplit.other).toBeCloseTo(0.04 * (1 - RAIN_SHIFT.value));
    expect(modalSplit.own_car).toBeCloseTo(0.36 + (0.04 * 0.15) / 2);
    expect(modalSplit.public_transport).toBeCloseTo(0.6 + (0.04 * 0.15) / 2);
    const total = Object.values(modalSplit).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1);
  });

  it('leaves the scenario as it is without rain or without other modes', () => {
    expect(applyRainShift(S1, DRY)).toBe(S1);
    expect(applyRainShift(S1, null)).toBe(S1);
    const noOther = {
      ...S1,
      modalSplit: { own_car: 0.4, public_transport: 0.6 },
    };
    expect(applyRainShift(noOther, RAINY)).toBe(noOther);
  });

  it('declares its share as an assumption', () => {
    expect(RAIN_SHIFT).toMatchObject({ source: null, isAssumption: true });
  });
});
