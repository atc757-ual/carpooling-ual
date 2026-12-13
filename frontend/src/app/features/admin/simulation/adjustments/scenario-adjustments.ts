import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { IonButton, IonInput } from '@ionic/angular';
import { ScenarioConfig } from '../../../../core/models/admin-simulation.model';
import {
  ADJUSTMENT_FIELDS,
  AdjustmentDrafts,
  AdjustmentName,
  draftsOf,
  fieldHint,
  readAdjustments,
} from './adjustment-fields';

// «Ajustar supuestos»: cambia valores del escenario elegido solo para la
// ejecución que se va a lanzar. La página guarda lo escrito y lo envía
@Component({
  selector: 'app-scenario-adjustments',
  imports: [IonButton, IonInput],
  templateUrl: './scenario-adjustments.html',
  styleUrl: './scenario-adjustments.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScenarioAdjustmentsForm {
  readonly scenario = input.required<ScenarioConfig>();
  readonly drafts = model.required<AdjustmentDrafts>();

  private readonly read = computed(() => readAdjustments(this.scenario(), this.drafts()));
  readonly fields = computed(() =>
    ADJUSTMENT_FIELDS.map((field) => ({
      name: field.name,
      label: field.label,
      hint: fieldHint(field, this.scenario()),
      isWide: field.isWide ?? false,
      value: this.drafts()[field.name],
      error: this.read().errors[field.name] ?? '',
    })),
  );
  readonly changes = computed(() => Object.keys(this.read().adjustments ?? {}).length);
  readonly countLabel = computed(() =>
    this.changes() === 1 ? '1 cambio' : `${this.changes()} cambios`,
  );
  // Hay algo escrito que no es del escenario, valga o no
  readonly isTouched = computed(
    () => this.changes() > 0 || Object.keys(this.read().errors).length > 0,
  );

  handleInput(name: AdjustmentName, event: CustomEvent<{ value?: string | null }>): void {
    this.drafts.update((drafts) => ({ ...drafts, [name]: event.detail.value ?? '' }));
  }

  handleReset(): void {
    this.drafts.set(draftsOf(this.scenario()));
  }
}
