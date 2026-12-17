import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  resource,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  IonBreadcrumb,
  IonBreadcrumbs,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonProgressBar,
} from '@ionic/angular';
import { rethrowUnlessApiError } from '../../../../core/models/api-error.model';
import { AdminSimulationsService } from '../../../../core/services/admin/admin-simulations.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { HeadingContent } from '../../../../shared/directives/heading-content.directive';
import { SimulationResultsView } from '../simulation-results/simulation-results';
import { comparisonLabel, formatDateTime, isActive, runStatusLabel } from '../simulation-labels';

const SIMULATION_PATH = '/admin/simulation';
const POLL_MS = 2000;

// Una ejecución de la simulación, en su pantalla (como el detalle de un viaje):
// su progreso mientras corre y, al terminar, sus resultados y el CSV. Se llega
// desde «Ejecutar» y desde el historial de Simulación
@Component({
  selector: 'app-admin-simulation-run-page',
  imports: [
    HeadingContent,
    IonBreadcrumb,
    IonBreadcrumbs,
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonProgressBar,
    SimulationResultsView,
  ],
  templateUrl: './admin-simulation-run.page.html',
  styleUrl: './admin-simulation-run.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSimulationRunPage {
  private readonly simulations = inject(AdminSimulationsService);
  private readonly confirm = inject(ConfirmService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  // Parámetro de la ruta (withComponentInputBinding)
  readonly id = input.required<string>();

  readonly run = resource({
    params: () => this.id(),
    loader: ({ params }) => this.simulations.get(params),
  });
  readonly current = computed(() => (this.run.hasValue() ? this.run.value() : null));
  readonly results = resource({
    params: () => {
      const run = this.current();
      return run?.status === 'finished' ? run.id : undefined;
    },
    loader: ({ params }) => this.simulations.results(params),
  });

  readonly isRunning = computed(() => {
    const run = this.current();
    return run !== null && isActive(run);
  });
  // «16 dic, 23:25 · Terminada»
  readonly summary = computed(() => {
    const run = this.current();
    return run ? `${formatDateTime(run.requestedAt)} · ${runStatusLabel(run.status)}` : null;
  });
  // Los datos de la ejecución, en la columna de 4
  readonly facts = computed(() => {
    const run = this.current();
    if (!run) {
      return [];
    }
    return [
      { label: 'Escenario', value: run.scenario },
      { label: 'Frente a', value: run.baselineScenario },
      { label: 'Estado', value: runStatusLabel(run.status) },
      { label: 'Réplicas', value: `${run.progress}/${run.replicas}` },
      { label: 'Semilla inicial', value: String(run.seed) },
      { label: 'Lanzada', value: formatDateTime(run.requestedAt) },
      { label: 'Copia del gemelo', value: formatDateTime(run.snapshotAt) },
    ];
  });

  protected readonly simulationPath = SIMULATION_PATH;
  protected readonly text = { comparisonLabel };

  constructor() {
    // Mientras corre, se consulta cada 2 s; se para al terminar o al salir
    effect(() => {
      if (this.isRunning()) {
        this.pollTimer ??= setInterval(() => this.run.reload(), POLL_MS);
      } else {
        this.stopPolling();
      }
    });
    inject(DestroyRef).onDestroy(() => this.stopPolling());
  }

  // Volver al historial donde se estaba (si se llegó desde él), desde la
  // cabecera móvil o desde la ruta (que lleva el enlace, pero no lo sigue)
  async handleBack(event?: Event): Promise<void> {
    event?.preventDefault();
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
      this.location.back();
      return;
    }
    await this.router.navigateByUrl(SIMULATION_PATH);
  }

  async handleCancel(): Promise<void> {
    const run = this.current();
    const isConfirmed = await this.confirm.ask({
      header: '¿Cancelar la ejecución?',
      message: 'Se perderán las réplicas hechas hasta ahora.',
      confirmText: 'Confirmar cancelación',
      cancelText: 'Seguir',
    });
    if (run && isConfirmed) {
      await this.simulations.cancel(run.id).catch(rethrowUnlessApiError);
      this.run.reload();
    }
  }

  // El CSV con el token de la sesión: se descarga como blob
  async handleExport(): Promise<void> {
    const run = this.current();
    if (!run) {
      return;
    }
    const blob = await this.simulations.csv(run.id);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const scenario = run.adjustments ? `${run.scenario}-ajustado` : run.scenario;
    link.download = `simulacion-${scenario}-${run.seed}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
