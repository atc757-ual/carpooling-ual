import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { ApiError } from '../../../core/models/api-error.model';
import { AdminSimulationSweepsService } from '../../../core/services/admin/admin-simulation-sweeps.service';
import { AdminSimulationsService } from '../../../core/services/admin/admin-simulations.service';
import { AdminSimulationPage } from './admin-simulation.page';
import { RUN, SCENARIOS } from './simulation.testing';

describe('AdminSimulationPage', () => {
  let fixture: ComponentFixture<AdminSimulationPage>;
  const simulations = { scenarios: vi.fn(), list: vi.fn(), start: vi.fn() };

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminSimulationPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: AdminSimulationsService, useValue: simulations },
        {
          provide: AdminSimulationSweepsService,
          useValue: { latest: vi.fn().mockResolvedValue(null), get: vi.fn(), start: vi.fn() },
        },
      ],
    });
    fixture = TestBed.createComponent(AdminSimulationPage);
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
    simulations.scenarios.mockResolvedValue(SCENARIOS);
    simulations.list.mockResolvedValue({ items: [], total: 0 });
  });

  it('explains each scenario and the chosen one with its settings', async () => {
    const root = await render();

    const radios = root.querySelectorAll('.simulation__scenario-summary');
    expect([...radios].map((summary) => summary.textContent?.trim())).toEqual([
      'Sin carpooling: la referencia',
      'Carpooling en condiciones normales',
    ]);
    const guide = root.querySelector('.simulation__guide');
    expect(guide?.textContent).toContain('S1: qué simula');
    expect(guide?.textContent).toContain(
      '¿Cuántos coches evita el carpooling en condiciones normales?',
    );
    expect(guide?.querySelector('.simulation__settings')?.textContent).toContain(
      '30 % de quienes van en coche',
    );

    fixture.componentInstance.handleScenario('S0');
    fixture.detectChanges();
    expect(root.querySelector('.simulation__guide')?.textContent).toContain(
      'Nadie (sin carpooling)',
    );
  });

  it('starts S1 against S0 by default and opens the new run', async () => {
    const root = await render();
    expect(root.textContent).toContain('Aún no hay ejecuciones');
    expect(fixture.componentInstance.startLabel()).toBe('Ejecutar S1 frente a S0');
    simulations.start.mockResolvedValue({ ...RUN, status: 'queued', progress: 0 });
    const navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    await fixture.componentInstance.handleStart();

    expect(simulations.start).toHaveBeenCalledWith({
      scenario: 'S1',
      baselineScenario: 'S0',
      replicas: 30,
      seed: 20261201,
    });
    // La nueva se sigue en su pantalla
    expect(navigateByUrl).toHaveBeenCalledWith('/admin/simulation/runs/r1');
  });

  it('starts an adjusted scenario, never the baseline, and not with invalid values', async () => {
    const root = await render();
    const page = fixture.componentInstance;
    simulations.start.mockResolvedValue({ ...RUN, adjustments: { adoptionRate: 0.5 } });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    page.drafts.update((drafts) => ({ ...drafts, adoptionRate: '500' }));
    await page.handleStart();
    expect(simulations.start).not.toHaveBeenCalled();

    page.drafts.update((drafts) => ({ ...drafts, adoptionRate: '50' }));
    expect(page.startLabel()).toBe('Ejecutar S1 ajustado frente a S0');
    await page.handleStart();
    expect(simulations.start).toHaveBeenCalledWith(
      expect.objectContaining({ scenario: 'S1', adjustments: { adoptionRate: 0.5 } }),
    );

    // Al cambiar de escenario, lo escrito vuelve a sus valores
    page.handleScenario('S0');
    fixture.detectChanges();
    expect(root.querySelector('app-scenario-adjustments')).toBeNull();
    expect(page.adjustments()).toBeNull();
    page.handleScenario('S1');
    expect(page.adjustments()).toBeNull();
  });

  it('tells an adjusted run apart in the history', async () => {
    const adjusted = { ...RUN, adjustments: { adoptionRate: 0.5, timeWindowMin: 30 } };
    simulations.list.mockResolvedValue({ items: [adjusted], total: 1 });

    const root = await render();

    expect(root.querySelector('.simulation__table')?.textContent).toContain(
      'S1 ajustado frente a S0',
    );
  });

  it('does not start with invalid numbers and shows the API error', async () => {
    await render();
    fixture.componentInstance.handleNumber(
      'replicas',
      new CustomEvent('ionInput', { detail: { value: '0' } }),
    );
    await fixture.componentInstance.handleStart();
    expect(simulations.start).not.toHaveBeenCalled();

    // Elegir escenario pone sus réplicas; después se cambian
    fixture.componentInstance.handleScenario('S0');
    fixture.componentInstance.handleNumber(
      'replicas',
      new CustomEvent('ionInput', { detail: { value: '5' } }),
    );
    simulations.start.mockRejectedValue(new ApiError('SIMULATION_ALREADY_RUNNING', 409));
    await fixture.componentInstance.handleStart();

    expect(simulations.start).toHaveBeenCalledWith(
      expect.objectContaining({ scenario: 'S0', replicas: 5 }),
    );
    expect(fixture.componentInstance.startError()).toContain('Ya hay una simulación en marcha');
  });

  it('lists the history 10 by 10 and opens each run in its screen', async () => {
    const running = { ...RUN, id: 'r2', status: 'running' as const, progress: 4 };
    const cancelled = { ...RUN, id: 'r3', status: 'cancelled' as const, criterionMet: null };
    simulations.list.mockResolvedValue({ items: [RUN, running, cancelled], total: 23 });
    const root = await render();
    const router = TestBed.inject(Router);

    expect(simulations.list).toHaveBeenCalledWith({ offset: 0, limit: 10 });
    expect(root.querySelector('app-pagination')?.textContent).toContain('1–10 de 23');
    const actions = [...root.querySelectorAll('.simulation__cell-action')].map((cell) =>
      cell.textContent?.trim(),
    );
    // La cancelada no tiene nada que ver
    expect(actions).toEqual(['Ver resultados', 'Ver progreso', '']);

    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await fixture.componentInstance.openRun('r2');
    expect(navigateByUrl).toHaveBeenCalledWith('/admin/simulation/runs/r2');

    // La página va en la URL, para seguir en ella al volver
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await fixture.componentInstance.handleHistoryOffset(10);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { offset: 10 }, queryParamsHandling: 'merge' }),
    );
    fixture.componentRef.setInput('offset', '10');
    await settle();
    expect(simulations.list).toHaveBeenLastCalledWith({ offset: 10, limit: 10 });
    fixture.destroy();
  });

  it('shows the run in progress, blocks another one and polls until it ends', async () => {
    // Solo el intervalo, simulado: lo demás (whenStable, promesas) va con el
    // reloj de verdad
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const running = { ...RUN, status: 'running' as const, progress: 12 };
      simulations.list.mockResolvedValue({ items: [running], total: 1 });
      const root = await render();

      expect(root.querySelector('.simulation__active')?.textContent).toContain('12/30 réplicas');
      expect(fixture.componentInstance.isRunning()).toBe(true);

      simulations.list.mockResolvedValue({ items: [RUN], total: 1 });
      await vi.advanceTimersByTimeAsync(2100);
      await settle();

      expect(fixture.componentInstance.isRunning()).toBe(false);
      expect(root.querySelector('.simulation__active')).toBeNull();
      // Al terminar, el historial se vuelve a pedir
      expect(simulations.list.mock.calls.length).toBeGreaterThanOrEqual(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reloads the history from the first page when a sweep starts', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const calls = simulations.list.mock.calls.length;

    await fixture.componentInstance.handleSweepStarted();
    await settle();

    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { offset: null } }),
    );
    expect(simulations.list.mock.calls.length).toBeGreaterThan(calls);
  });
});
