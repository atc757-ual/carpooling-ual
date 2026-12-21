import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IonCard, IonCardContent, IonCardHeader, IonCardTitle } from '@ionic/angular';
import { TwinAblation } from '../../../../core/models/admin-simulation.model';
import { twinAblationRows, twinAblationVerdict } from './twin-ablation-labels';

// HE2 (exploratoria): el mismo día de S5 con retrasos, con y sin gemelo
// digital. No cuenta para el criterio de éxito, así que va aparte de los KPI
@Component({
  selector: 'app-twin-ablation-card',
  imports: [IonCard, IonCardContent, IonCardHeader, IonCardTitle],
  templateUrl: './twin-ablation-card.html',
  styleUrl: './twin-ablation-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TwinAblationCard {
  readonly ablation = input.required<TwinAblation>();

  readonly rows = computed(() => twinAblationRows(this.ablation()));
  readonly verdict = computed(() => twinAblationVerdict(this.ablation()));
}
