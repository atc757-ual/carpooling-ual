import { TestBed } from '@angular/core/testing';
import { SimulationResults } from '../../../../core/models/admin-simulation.model';
import { RESULTS, RUN, TWIN_ABLATION } from '../simulation.testing';
import { SimulationResultsView } from './simulation-results';

async function render(summary: Partial<SimulationResults['summary']>): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(SimulationResultsView);
  fixture.componentRef.setInput('run', { ...RUN, scenario: 'S5' });
  fixture.componentRef.setInput('results', {
    ...RESULTS,
    summary: { ...RESULTS.summary, ...summary },
  });
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('SimulationResultsView, with and without the twin', () => {
  it('compares both variants in a table with its headers', async () => {
    const card = (await render({ twinAblation: TWIN_ABLATION })).querySelector(
      'app-twin-ablation-card',
    );
    const headers = [...(card?.querySelectorAll('thead th') ?? [])].map((th) =>
      th.textContent?.trim(),
    );

    expect(headers).toEqual(['Medida', 'Con gemelo', 'Sin gemelo', 'Diferencia']);
    expect(card?.querySelectorAll('tbody th[scope="row"]')).toHaveLength(3);
    expect(card?.querySelector('.status')?.textContent).toBe('HE2: mejora demostrada');
    expect(card?.textContent).toContain('no cuenta para el criterio de éxito');
  });

  it.each([null, undefined])('hides the card when the run has no comparison (%s)', async (none) => {
    const view = await render({ twinAblation: none });

    expect(view.querySelector('app-twin-ablation-card')).toBeNull();
  });
});
