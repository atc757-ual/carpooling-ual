import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { AdminSimulationsService } from '../../../../core/services/admin/admin-simulations.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { RESULTS, RUN } from '../simulation.testing';
import { AdminSimulationRunPage } from './admin-simulation-run.page';

describe('AdminSimulationRunPage', () => {
  let fixture: ComponentFixture<AdminSimulationRunPage>;
  const simulations = { get: vi.fn(), results: vi.fn(), cancel: vi.fn(), csv: vi.fn() };
  const ask = vi.fn();

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminSimulationRunPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: AdminSimulationsService, useValue: simulations },
        { provide: ConfirmService, useValue: { ask } },
      ],
    });
    fixture = TestBed.createComponent(AdminSimulationRunPage);
    fixture.componentRef.setInput('id', 'r1');
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    for (let round = 0; round < 3; round++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    simulations.get.mockResolvedValue(RUN);
    simulations.results.mockResolvedValue(RESULTS);
  });

  it('shows the results of a finished run and sums it up in the heading', async () => {
    const root = await render();

    expect(simulations.get).toHaveBeenCalledWith('r1');
    expect(root.querySelector('app-simulation-results')?.textContent).toContain(
      '30/30 réplicas · criterio cumplido',
    );
    expect(root.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toContain(
      '07:00: S0 10, S1 8',
    );
    expect(fixture.componentInstance.summary()).toContain('Terminada');
    // Los datos, con la exportación, en la columna de 4
    const data = root.querySelector('.run__data')?.textContent ?? '';
    expect(data).toContain('Semilla inicial');
    expect(data).toContain('30/30');
    expect(root.querySelector('.admin-detail__aside')?.textContent).toContain('Exportar CSV');
    expect(root.querySelector('.status--accepted')?.textContent).toContain('criterio cumplido');
  });

  it('tells an adjusted run apart in the results and the CSV name', async () => {
    simulations.get.mockResolvedValue({
      ...RUN,
      adjustments: { adoptionRate: 0.5, timeWindowMin: 30 },
    });
    const root = await render();

    const results = root.querySelector('app-simulation-results')?.textContent;
    expect(results).toContain('S1 ajustado frente a S0');
    expect(results).toContain('adopción del 50 % · margen de 30 min');

    simulations.csv.mockResolvedValue(new Blob(['replica']));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('simulacion-S1-ajustado-7.csv');
    });
    await fixture.componentInstance.handleExport();
    expect(click).toHaveBeenCalled();
    expect(revokeUrl).toHaveBeenCalledWith('blob:csv');
    click.mockRestore();
  });

  it('polls a running run every 2 seconds until it finishes', async () => {
    // Solo el intervalo, simulado: lo demás (whenStable, promesas) va con el
    // reloj de verdad
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      simulations.get.mockResolvedValue({ ...RUN, status: 'running', progress: 12 });
      const root = await render();
      expect(root.textContent).toContain('12/30 réplicas');

      simulations.get.mockResolvedValue(RUN);
      await vi.advanceTimersByTimeAsync(2100);
      await settle();

      expect(simulations.get).toHaveBeenCalledTimes(2);
      expect(fixture.componentInstance.isRunning()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels a running run after confirming it', async () => {
    simulations.get.mockResolvedValue({ ...RUN, status: 'running', progress: 3 });
    await render();
    ask.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    simulations.cancel.mockResolvedValue({ ...RUN, status: 'cancelled' });

    await fixture.componentInstance.handleCancel();
    expect(simulations.cancel).not.toHaveBeenCalled();
    await fixture.componentInstance.handleCancel();
    expect(simulations.cancel).toHaveBeenCalledWith('r1');
    fixture.destroy();
  });

  it('explains a cancelled or failed run has no results', async () => {
    simulations.get.mockResolvedValue({ ...RUN, status: 'cancelled', criterionMet: null });
    const root = await render();
    expect(root.textContent).toContain('Se canceló antes de terminar');
    expect(simulations.results).not.toHaveBeenCalled();
  });

  it('says so when the run does not exist', async () => {
    simulations.get.mockRejectedValue(new Error('404'));
    const root = await render();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'No se ha encontrado la ejecución',
    );
  });

  it('goes back to the history it came from, or to Simulación', async () => {
    await render();
    const router = TestBed.inject(Router);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    await fixture.componentInstance.handleBack(new Event('click'));

    expect(navigateByUrl).toHaveBeenCalledWith('/admin/simulation');
  });
});
