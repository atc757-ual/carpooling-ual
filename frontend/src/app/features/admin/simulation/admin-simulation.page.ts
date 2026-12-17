import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonInput,
  IonRadio,
  IonRadioGroup,
} from '@ionic/angular';
import { SimulationRun } from '../../../core/models/admin-simulation.model';
import { ApiError } from '../../../core/models/api-error.model';
import { AdminSimulationsService } from '../../../core/services/admin/admin-simulations.service';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { AdminSectionTabs } from '../../../shared/components/layout/admin-section-tabs/admin-section-tabs';
import { Pagination } from '../../../shared/components/ui/pagination/pagination';
import { HeadingContent } from '../../../shared/directives/heading-content.directive';
import { draftsOf, readAdjustments } from './adjustments/adjustment-fields';
import { ScenarioAdjustmentsForm } from './adjustments/scenario-adjustments';
import { SensitivitySweep } from './sensitivity/sensitivity-sweep';
import { scenarioGuide, scenarioSettings } from './scenario-guide';
import { comparisonLabel, formatDateTime, isActive, runStatusLabel } from './simulation-labels';
import { DIGITAL_TWIN_TABS } from '../admin-sections';

const BASELINE = 'S0';
const DEFAULT_SCENARIO = 'S1';
// Semilla de la evaluación definitiva: sus 30 réplicas usan 20261201–20261230,
// fijadas el 15/12/2026 antes de ejecutarla (docs/supuestos-simulacion.md)
const DEFAULT_SEED = 20261201;
const MAX_REPLICAS = 100;
const MAX_SEED = 2_147_483_647;
const POLL_MS = 2000;
export const HISTORY_PAGE_SIZE = 10;
const RUNS_PATH = '/admin/simulation/runs';

function isWholeNumber(value: number, max: number, min = 0): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

// Simulación de escenarios del panel (RF-15 a RF-20, CU-09 y CU-10): configurar
// y lanzar un escenario frente a la base y el historial, de 10 en 10. Cada
// ejecución (su progreso y sus resultados) se abre en su pantalla
@Component({
  selector: 'app-admin-simulation-page',
  imports: [
    AdminSectionTabs,
    HeadingContent,
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonInput,
    IonRadio,
    IonRadioGroup,
    Pagination,
    ScenarioAdjustmentsForm,
    SensitivitySweep,
  ],
  templateUrl: './admin-simulation.page.html',
  styleUrl: './admin-simulation.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSimulationPage {
  protected readonly sectionTabs = DIGITAL_TWIN_TABS;
  protected readonly pageSize = HISTORY_PAGE_SIZE;
  private readonly simulations = inject(AdminSimulationsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  readonly scenarios = resource({ loader: () => this.simulations.scenarios() });
  // La página del historial va en la URL (?offset=), como en Usuarios: al
  // volver de una ejecución se sigue en la misma (withComponentInputBinding)
  readonly offset = input<string>();
  readonly historyOffset = computed(() => Math.max(Number(this.offset()) || 0, 0));
  readonly history = resource({
    params: () => this.historyOffset(),
    loader: ({ params }) => this.simulations.list({ offset: params, limit: HISTORY_PAGE_SIZE }),
  });
  // La más reciente, para saber si hay una en marcha (solo una a la vez)
  readonly latest = resource({ loader: () => this.simulations.list({ offset: 0, limit: 1 }) });
  readonly activeRun = computed(() => {
    const run = this.latest.value()?.items[0];
    return run && isActive(run) ? run : null;
  });
  readonly isRunning = computed(() => this.activeRun() !== null);

  // Formulario: S1 por defecto, con las réplicas de su escenario
  readonly scenario = linkedSignal(() => {
    const codes = (this.scenarios.value() ?? []).map(({ code }) => code);
    return codes.includes(DEFAULT_SCENARIO) ? DEFAULT_SCENARIO : (codes[0] ?? '');
  });
  readonly selectedScenario = computed(() =>
    this.scenarios.value()?.find(({ code }) => code === this.scenario()),
  );
  // Qué representa el escenario elegido y su configuración, contada en claro
  readonly selectedGuide = computed(() => {
    const selected = this.selectedScenario();
    return selected
      ? { guide: scenarioGuide(selected.code), settings: scenarioSettings(selected) }
      : null;
  });
  protected readonly summaryOf = (code: string): string => scenarioGuide(code)?.summary ?? '';
  readonly replicas = linkedSignal(() => this.selectedScenario()?.replicas ?? 30);
  readonly seed = signal(DEFAULT_SEED);
  readonly isReplicasValid = computed(() => isWholeNumber(this.replicas(), MAX_REPLICAS, 1));
  readonly isSeedValid = computed(() => isWholeNumber(this.seed(), MAX_SEED));
  // «Ajustar supuestos»: lo escrito parte de los valores del escenario elegido
  readonly adjustableScenario = computed(() => {
    const selected = this.selectedScenario();
    return selected && selected.code !== BASELINE ? selected : null;
  });
  readonly drafts = linkedSignal(() => draftsOf(this.selectedScenario()));
  private readonly readDrafts = computed(() => {
    const config = this.adjustableScenario();
    return config ? readAdjustments(config, this.drafts()) : { adjustments: null, errors: {} };
  });
  readonly adjustments = computed(() => this.readDrafts().adjustments);
  readonly isAdjustmentsValid = computed(() => Object.keys(this.readDrafts().errors).length === 0);
  readonly startLabel = computed(
    () =>
      `Ejecutar ${comparisonLabel({
        scenario: this.scenario(),
        baselineScenario: BASELINE,
        adjustments: this.adjustments(),
      })}`,
  );
  readonly isStarting = signal(false);
  readonly startError = signal<string | null>(null);

  readonly historyTotal = computed(() => this.history.value()?.total ?? 0);
  readonly historyRows = computed(() =>
    (this.history.value()?.items ?? []).map((run) => ({
      run,
      date: formatDateTime(run.requestedAt),
      comparison: comparisonLabel(run),
      status: runStatusLabel(run.status),
      criterion: criterionLabel(run),
      action: actionLabel(run),
    })),
  );

  protected readonly text = { comparisonLabel };

  constructor() {
    // Mientras hay una en marcha, se consulta cada 2 s; al terminar, se
    // recarga el historial. Se para al salir de la pantalla
    effect(() => {
      if (this.isRunning()) {
        this.pollTimer ??= setInterval(() => this.latest.reload(), POLL_MS);
      } else if (this.pollTimer !== null) {
        this.stopPolling();
        this.history.reload();
      }
    });
    inject(DestroyRef).onDestroy(() => this.stopPolling());
  }

  handleScenario(code: unknown): void {
    if (typeof code === 'string') {
      this.scenario.set(code);
    }
  }

  handleNumber(target: 'replicas' | 'seed', event: CustomEvent<{ value?: string | null }>): void {
    const value = Number(event.detail.value);
    this[target].set(Number.isFinite(value) ? value : Number.NaN);
  }

  async handleHistoryOffset(offset: number): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { offset: offset || null },
      queryParamsHandling: 'merge',
    });
  }

  // Un barrido lanzado: aparece arriba del historial y bloquea «Ejecutar»
  async handleSweepStarted(): Promise<void> {
    await this.handleHistoryOffset(0);
    this.history.reload();
    this.latest.reload();
  }

  async handleStart(): Promise<void> {
    if (
      !this.isReplicasValid() ||
      !this.isSeedValid() ||
      !this.isAdjustmentsValid() ||
      this.isStarting()
    ) {
      return;
    }
    const adjustments = this.adjustments();
    this.isStarting.set(true);
    this.startError.set(null);
    try {
      const run = await this.simulations.start({
        scenario: this.scenario(),
        baselineScenario: BASELINE,
        replicas: this.replicas(),
        seed: this.seed(),
        ...(adjustments && { adjustments }),
      });
      await this.openRun(run.id);
    } catch (error) {
      this.startError.set(getErrorMessage(ApiError.fromHttpError(error)));
    } finally {
      this.isStarting.set(false);
    }
  }

  async openRun(runId: string): Promise<void> {
    await this.router.navigateByUrl(`${RUNS_PATH}/${runId}`);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}

function criterionLabel(run: SimulationRun): string {
  if (run.criterionMet === null) {
    return '—';
  }
  return run.criterionMet ? 'Cumplido' : 'No cumplido';
}

// Qué se abre: los resultados de la terminada o el progreso de la que corre;
// la cancelada o fallida no tiene nada que ver
function actionLabel(run: SimulationRun): string | null {
  if (run.status === 'finished') {
    return 'Ver resultados';
  }
  return isActive(run) ? 'Ver progreso' : null;
}
