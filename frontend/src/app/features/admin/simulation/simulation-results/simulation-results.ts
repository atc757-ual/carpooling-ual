import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SimulationResults, SimulationRun } from '../../../../core/models/admin-simulation.model';
import { adjustmentsSummary } from '../adjustments/adjustment-fields';
import { comparisonLabel, resultKpis } from '../simulation-labels';
import { SlotChart, splitByLeg } from '../slot-chart/slot-chart';
import { TwinAblationCard } from '../twin-ablation/twin-ablation-card';
import { IonCardContent, IonCardHeader, IonCardTitle } from '@ionic/angular';

// Resultados de una ejecución terminada: si cumple el criterio, las tarjetas
// de KPI y la gráfica por franja (RF-18, RF-20)
@Component({
  selector: 'app-simulation-results',
  imports: [IonCardContent, IonCardHeader, IonCardTitle, SlotChart, TwinAblationCard],
  templateUrl: './simulation-results.html',
  styleUrl: './simulation-results.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SimulationResultsView {
  readonly run = input.required<SimulationRun>();
  readonly results = input.required<SimulationResults>();

  readonly title = computed(() => `Resultados · ${comparisonLabel(this.run())}`);
  // Los supuestos que se cambiaron, si los hay
  readonly adjustments = computed(() => {
    const { adjustments } = this.run();
    return adjustments ? adjustmentsSummary(adjustments) : null;
  });
  readonly legs = computed(() => splitByLeg(this.results().series));
  readonly kpis = computed(() => resultKpis(this.results(), this.run().baselineScenario));
  readonly criterion = computed(() => {
    const results = this.results();
    const replicas = `${results.replicas}/${this.run().replicas} réplicas`;
    return results.criterionMet
      ? { label: `${replicas} · criterio cumplido`, tone: 'accepted' }
      : { label: `${replicas} · criterio no cumplido`, tone: 'danger' };
  });
}
