import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  signal,
} from '@angular/core';
import {
  IonButton,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonInput,
  IonProgressBar,
} from '@ionic/angular';
import {
  ScenarioAdjustments,
  SweepParameter,
} from '../../../../core/models/admin-simulation.model';
import { ApiError } from '../../../../core/models/api-error.model';
import { AdminSimulationSweepsService } from '../../../../core/services/admin/admin-simulation-sweeps.service';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { SensitivityChart } from './sensitivity-chart';
import {
  DEFAULT_VALUES,
  parseValues,
  sweepProgress,
  sweepProgressLabel,
  sweepRow,
} from './sweep-labels';

const BASELINE = 'S0';
const POLL_MS = 2000;

// Análisis de sensibilidad (capítulo 11): el escenario elegido arriba se
// repite con varios valores de un supuesto (% en coche o adopción), una
// ejecución por valor y con las mismas semillas. Muestra el último barrido:
// su progreso y, al terminar, el gráfico y la tabla
@Component({
  selector: 'app-sensitivity-sweep',
  imports: [
    IonButton,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonInput,
    IonProgressBar,
    SensitivityChart,
  ],
  templateUrl: './sensitivity-sweep.html',
  styleUrl: './sensitivity-sweep.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SensitivitySweep {
  private readonly sweeps = inject(AdminSimulationSweepsService);
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  // Del formulario de la página
  readonly scenario = input.required<string>();
  readonly replicas = input.required<number>();
  readonly seed = input.required<number>();
  // Otra ejecución en marcha: el simulador atiende una a la vez
  readonly isBlocked = input(false);
  // Los supuestos ajustados arriba («Ajustar supuestos»): cada variante los
  // usa; si se ajusta el mismo que se varía, manda el barrido. Con algún
  // ajuste mal escrito no se puede lanzar
  readonly adjustments = input<ScenarioAdjustments | null>(null);
  readonly isAdjustmentsValid = input(true);
  readonly started = output<void>();

  readonly parameter = signal<SweepParameter>('ownCarShare');
  // Cada supuesto con lo que significa, que se ve al elegirlo
  protected readonly parameters: readonly {
    value: SweepParameter;
    label: string;
    description: string;
  }[] = [
    {
      value: 'ownCarShare',
      label: 'En coche',
      description:
        'Qué parte de los usuarios va al campus en su coche. Cambia también la base (S0): es la misma población.',
    },
    {
      value: 'adoptionRate',
      label: 'Adopción',
      description: 'Qué parte de quienes van en coche se apunta al carpooling. La base no cambia.',
    },
    {
      value: 'nonCarAdoptionRate',
      label: 'Otros modos',
      description:
        'Qué parte de quienes van en bus o de otra forma se apunta, sobre todo como pasajeros. No evitan coches, pero ganan una opción de movilidad.',
    },
    {
      value: 'detourWeight',
      label: 'Peso del desvío',
      description:
        'Cuánto pesa el desvío en la puntuación del matching (la hora pesa el resto; hoy, 60 %). El primer valor es el actual y los demás, propuestas: cada una se recomienda solo si evita más vehículos con las mismas semillas y cubre al menos el 70 % (filtro por recompensa). Solo cambia el escenario.',
    },
  ];
  readonly parameterDescription = computed(
    () => this.parameters.find(({ value }) => value === this.parameter())?.description ?? '',
  );
  readonly valuesText = linkedSignal(() => DEFAULT_VALUES[this.parameter()]);
  readonly values = computed(() => parseValues(this.valuesText()));
  readonly isStarting = signal(false);
  readonly startError = signal<string | null>(null);

  // El barrido lanzado aquí o, si no, el más reciente
  private readonly sweepId = signal<string | null>(null);
  readonly sweep = resource({
    params: () => ({ id: this.sweepId() }),
    loader: ({ params }) => (params.id ? this.sweeps.get(params.id) : this.sweeps.latest()),
  });
  readonly current = computed(() => (this.sweep.hasValue() ? this.sweep.value() : null));
  readonly isRunning = computed(() => this.current()?.status === 'running');
  readonly progressLabel = computed(() => {
    const sweep = this.current();
    return sweep ? sweepProgressLabel(sweep) : '';
  });
  readonly progress = computed(() => {
    const sweep = this.current();
    return sweep ? sweepProgress(sweep) : 0;
  });
  readonly rows = computed(() => this.current()?.variants.map(sweepRow) ?? []);
  // Los ajustes que de verdad se envían: sin el supuesto que se varía
  private readonly sentAdjustments = computed(() => {
    const adjustments = this.adjustments();
    if (!adjustments) return null;
    const kept = Object.fromEntries(
      Object.entries(adjustments).filter(([name]) => name !== this.parameter()),
    ) as ScenarioAdjustments;
    return Object.keys(kept).length > 0 ? kept : null;
  });
  readonly isAdjusted = computed(() => this.sentAdjustments() !== null);
  readonly startLabel = computed(
    () => `Analizar ${this.scenario()}${this.isAdjusted() ? ' ajustado' : ''} con estos valores`,
  );
  readonly canStart = computed(
    () =>
      this.values() !== null &&
      this.scenario() !== '' &&
      this.isAdjustmentsValid() &&
      !this.isBlocked() &&
      !this.isRunning() &&
      !this.isStarting(),
  );

  constructor() {
    // Mientras el barrido está en marcha, se consulta cada 2 s
    effect(() => {
      if (this.isRunning()) {
        this.pollTimer ??= setInterval(() => this.sweep.reload(), POLL_MS);
      } else {
        this.stopPolling();
      }
    });
    inject(DestroyRef).onDestroy(() => this.stopPolling());
  }

  handleParameter(value: unknown): void {
    const option = this.parameters.find((parameter) => parameter.value === value);
    if (option) {
      this.parameter.set(option.value);
    }
  }

  handleValues(event: CustomEvent<{ value?: string | null }>): void {
    this.valuesText.set(event.detail.value ?? '');
  }

  async handleStart(): Promise<void> {
    const values = this.values();
    if (!this.canStart() || values === null) {
      return;
    }
    this.isStarting.set(true);
    this.startError.set(null);
    try {
      const sweep = await this.sweeps.start({
        scenario: this.scenario(),
        baselineScenario: BASELINE,
        replicas: this.replicas(),
        seed: this.seed(),
        parameter: this.parameter(),
        values,
        ...(this.sentAdjustments() && { adjustments: this.sentAdjustments()! }),
      });
      this.sweepId.set(sweep.id);
      this.started.emit();
    } catch (error) {
      this.startError.set(getErrorMessage(ApiError.fromHttpError(error)));
    } finally {
      this.isStarting.set(false);
    }
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
