import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { ScenarioAdjustments } from '../../../../core/models/admin-simulation.model';
import { ApiError } from '../../../../core/models/api-error.model';
import { AdminSimulationSweepsService } from '../../../../core/services/admin/admin-simulation-sweeps.service';
import { SensitivitySweep } from './sensitivity-sweep';
import { RUNNING_SWEEP, SWEEP } from './sweep.testing';

describe('SensitivitySweep', () => {
  let fixture: ComponentFixture<SensitivitySweep>;
  const sweeps = { latest: vi.fn(), get: vi.fn(), start: vi.fn() };

  async function render(
    inputs: {
      isBlocked?: boolean;
      adjustments?: ScenarioAdjustments | null;
      isAdjustmentsValid?: boolean;
    } = {},
  ): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [SensitivitySweep],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        { provide: AdminSimulationSweepsService, useValue: sweeps },
      ],
    });
    fixture = TestBed.createComponent(SensitivitySweep);
    fixture.componentRef.setInput('scenario', 'S1');
    fixture.componentRef.setInput('replicas', 30);
    fixture.componentRef.setInput('seed', 7);
    fixture.componentRef.setInput('isBlocked', inputs.isBlocked ?? false);
    fixture.componentRef.setInput('adjustments', inputs.adjustments ?? null);
    fixture.componentRef.setInput('isAdjustmentsValid', inputs.isAdjustmentsValid ?? true);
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
    sweeps.latest.mockResolvedValue(null);
  });

  afterEach(() => vi.useRealTimers());

  it('offers the values of the thesis for each assumption', async () => {
    await render();
    const sweep = fixture.componentInstance;

    expect(sweep.valuesText()).toBe('20, 30, 50');
    expect(sweep.startLabel()).toBe('Analizar S1 con estos valores');
    sweep.handleParameter('adoptionRate');
    expect(sweep.valuesText()).toBe('10, 30, 50');
    sweep.handleParameter('nonCarAdoptionRate');
    expect(sweep.valuesText()).toBe('5, 10, 20');
    sweep.handleParameter('speed');
    expect(sweep.parameter()).toBe('nonCarAdoptionRate');
  });

  it('explains the assumption chosen', async () => {
    const root = await render();
    const sweep = fixture.componentInstance;
    const help = () => root.querySelector('.sweep__parameter-help')?.textContent ?? '';

    expect(help()).toContain('va al campus en su coche');
    sweep.handleParameter('nonCarAdoptionRate');
    fixture.detectChanges();
    expect(help()).toContain('van en bus o de otra forma');
  });

  it('switches the assumption with the segmented tabs', async () => {
    const root = await render();
    const options = root.querySelectorAll<HTMLButtonElement>('.segmented-tabs__option');

    expect(options[0].getAttribute('aria-pressed')).toBe('true');
    options[1].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.parameter()).toBe('adoptionRate');
    expect(options[1].getAttribute('aria-pressed')).toBe('true');
    expect(options[0].classList).not.toContain('segmented-tabs__option--selected');
  });

  it('starts the sweep with the scenario of the page and shows it', async () => {
    const started = vi.fn();
    await render();
    fixture.componentInstance.started.subscribe(started);
    sweeps.start.mockResolvedValue(SWEEP);
    sweeps.get.mockResolvedValue(SWEEP);

    await fixture.componentInstance.handleStart();
    await settle();

    expect(sweeps.start).toHaveBeenCalledWith({
      scenario: 'S1',
      baselineScenario: 'S0',
      replicas: 30,
      seed: 7,
      parameter: 'ownCarShare',
      values: [0.2, 0.3, 0.5],
    });
    expect(sweeps.get).toHaveBeenCalledWith('sweep-1');
    expect(started).toHaveBeenCalled();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-sensitivity-chart')).not.toBeNull();
    expect(root.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(root.textContent).toContain('Terminado');
    // La columna de quien viene en bus, solo al variar nonCarAdoptionRate
    expect(root.textContent).not.toContain('Desde el bus');
  });

  it('adds the column of who came by bus when that is the assumption', async () => {
    sweeps.latest.mockResolvedValue({ ...SWEEP, parameter: 'nonCarAdoptionRate' });
    await render();
    await settle();

    const headers = [...(fixture.nativeElement as HTMLElement).querySelectorAll('thead th')];
    expect(headers.map((header) => header.textContent?.trim())).toContain('Desde el bus');
  });

  it('does not start with invalid values or while another run is active', async () => {
    await render({ isBlocked: true });
    const sweep = fixture.componentInstance;

    expect(sweep.canStart()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'el simulador atiende una a la vez',
    );
    fixture.componentRef.setInput('isBlocked', false);
    sweep.handleValues(new CustomEvent('ionInput', { detail: { value: '30' } }));
    expect(sweep.values()).toBeNull();
    expect(sweep.canStart()).toBe(false);

    await sweep.handleStart();
    expect(sweeps.start).not.toHaveBeenCalled();
  });

  it('runs every value with the adjusted assumptions, without the one it varies', async () => {
    const root = await render({ adjustments: { timeWindowMin: 60, adoptionRate: 0.5 } });
    const sweep = fixture.componentInstance;
    sweeps.start.mockResolvedValue(SWEEP);
    sweeps.get.mockResolvedValue(SWEEP);

    expect(sweep.startLabel()).toBe('Analizar S1 ajustado con estos valores');
    expect(root.textContent).toContain('con los supuestos ajustados arriba');
    sweep.handleParameter('adoptionRate');
    await sweep.handleStart();

    expect(sweeps.start).toHaveBeenCalledWith(
      expect.objectContaining({
        parameter: 'adoptionRate',
        adjustments: { timeWindowMin: 60 },
      }),
    );
  });

  it('sends no adjustments when only the varied assumption was adjusted', async () => {
    await render({ adjustments: { adoptionRate: 0.5 } });
    const sweep = fixture.componentInstance;
    sweeps.start.mockResolvedValue(SWEEP);
    sweeps.get.mockResolvedValue(SWEEP);

    sweep.handleParameter('adoptionRate');
    expect(sweep.startLabel()).toBe('Analizar S1 con estos valores');
    await sweep.handleStart();

    expect(sweeps.start.mock.lastCall?.[0]).not.toHaveProperty('adjustments');
  });

  it('does not start with invalid adjustments', async () => {
    await render({ adjustments: { timeWindowMin: 60 }, isAdjustmentsValid: false });

    expect(fixture.componentInstance.canStart()).toBe(false);
  });

  it('says why the sweep could not start', async () => {
    await render();
    sweeps.start.mockRejectedValue(new ApiError('SIMULATION_ALREADY_RUNNING', 409));

    await fixture.componentInstance.handleStart();
    await settle();

    expect(fixture.componentInstance.startError()).not.toBeNull();
    expect(fixture.componentInstance.isStarting()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).not.toBeNull();
  });

  it('shows the latest sweep and polls it while it runs', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    sweeps.latest.mockResolvedValue(RUNNING_SWEEP);
    const root = await render();

    expect(root.textContent).toContain('Variante 2 de 3 · 12/30 réplicas');
    expect(root.querySelector('ion-progress-bar')).not.toBeNull();
    expect(fixture.componentInstance.canStart()).toBe(false);

    sweeps.latest.mockResolvedValue(SWEEP);
    vi.advanceTimersByTime(2000);
    await settle();

    expect(sweeps.latest).toHaveBeenCalledTimes(2);
    expect(root.textContent).toContain('Terminado');
    expect(root.querySelector('ion-progress-bar')).toBeNull();
  });
});
