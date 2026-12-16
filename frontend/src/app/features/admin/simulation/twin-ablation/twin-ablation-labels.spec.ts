import { TwinAblation } from '../../../../core/models/admin-simulation.model';
import { TWIN_ABLATION } from '../simulation.testing';
import { twinAblationRows, twinAblationVerdict } from './twin-ablation-labels';

function withGain(gain: Partial<TwinAblation['recoveryGain']>): TwinAblation {
  return { ...TWIN_ABLATION, recoveryGain: { ...TWIN_ABLATION.recoveryGain, ...gain } };
}

describe('twinAblationRows', () => {
  it('compares each measure with and without the twin', () => {
    expect(twinAblationRows(TWIN_ABLATION)).toEqual([
      {
        label: 'Encuentran otro viaje',
        withTwin: '79,4 %',
        withoutTwin: '71,7 %',
        difference: '+7,7 puntos',
      },
      {
        label: 'Espera en la recogida',
        withTwin: '4,1 min',
        withoutTwin: '5,6 min',
        difference: '−1,5 min',
      },
      {
        label: 'Retraso al llegar',
        withTwin: '6,3 min',
        withoutTwin: '7,5 min',
        difference: '−1,2 min',
      },
    ]);
  });

  it('shows a loss with its sign', () => {
    expect(twinAblationRows(withGain({ meanDifference: -1.3 }))[0].difference).toBe('−1,3 puntos');
  });

  it.each([0, 0.04, -0.04])('shows %s as no difference, without a sign', (meanDifference) => {
    expect(twinAblationRows(withGain({ meanDifference }))[0].difference).toBe('0 puntos');
  });
});

describe('twinAblationVerdict', () => {
  it('says the improvement is proven when the test rejects the null hypothesis', () => {
    expect(twinAblationVerdict(TWIN_ABLATION)).toMatchObject({
      label: 'HE2: mejora demostrada',
      tone: 'success',
    });
  });

  it('says it is not proven otherwise, even with a positive mean', () => {
    expect(twinAblationVerdict(withGain({ rejectsNull: false }))).toMatchObject({
      label: 'HE2: mejora no demostrada',
      tone: 'neutral',
    });
  });

  it('tells how many passengers are affected and how it is tested', () => {
    const verdict = twinAblationVerdict(TWIN_ABLATION);

    expect(verdict.summary).toContain(
      'afecta a 214 pasajeros por día y 64 buscan otro sin soltar su plaza',
    );
    expect(verdict.detail).toContain('α = 0,05, unilateral, 30 réplicas');
  });
});
