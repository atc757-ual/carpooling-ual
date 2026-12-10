import { Component, computed, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { waterOutline } from 'ionicons/icons';
import { DailySimulationDay } from '../../../../../core/models/admin-daily-simulation.model';
import { shortDate } from '../daily-labels';
import { dailyChart, dailyChartLabel } from './daily-chart.util';

const WIDTH = 600;
const HEIGHT = 160;

// La evolución diaria de los vehículos evitados y las solicitudes cubiertas,
// con los objetivos (15 % y 70 %) en discontinua. Los días sin simular cortan
// la línea; la lluvia, con una gota. Las cifras van también en la tabla
@Component({
  selector: 'app-daily-chart',
  imports: [IonIcon],
  template: `
    <svg
      class="daily-chart__svg"
      [attr.viewBox]="'-8 -16 ' + (width + 16) + ' ' + (height + 36)"
      role="img"
      [attr.aria-label]="label()"
    >
      <line
        class="daily-chart__target daily-chart__target--covered"
        x1="0"
        [attr.x2]="width"
        [attr.y1]="chart().coveredTargetY"
        [attr.y2]="chart().coveredTargetY"
      />
      <line
        class="daily-chart__target daily-chart__target--avoided"
        x1="0"
        [attr.x2]="width"
        [attr.y1]="chart().avoidedTargetY"
        [attr.y2]="chart().avoidedTargetY"
      />
      @for (mark of chart().marks; track mark.date) {
        @if (!mark.isSimulated) {
          <rect
            class="daily-chart__gap"
            [attr.x]="mark.x - 6"
            y="0"
            width="12"
            [attr.height]="height"
          />
        }
        @if (mark.isRainy) {
          <path
            class="daily-chart__rain"
            [attr.transform]="'translate(' + mark.x + ' -9)'"
            d="M0,-6 C3,-2 4,0 4,2 A4,4 0 0 1 -4,2 C-4,0 -3,-2 0,-6 Z"
          />
        }
        <text
          class="daily-chart__date"
          [attr.x]="mark.x"
          [attr.y]="height + 16"
          text-anchor="middle"
        >
          {{ dateOf(mark.date) }}
        </text>
      }
      @for (points of chart().covered; track $index) {
        <polyline class="daily-chart__line daily-chart__line--covered" [attr.points]="points" />
      }
      @for (points of chart().avoided; track $index) {
        <polyline class="daily-chart__line daily-chart__line--avoided" [attr.points]="points" />
      }
      @for (dot of chart().avoidedDots; track dot.x) {
        <circle class="daily-chart__dot" [attr.cx]="dot.x" [attr.cy]="dot.y" r="3" />
      }
    </svg>
    <ul class="daily-chart__legend text-caption">
      <li>
        <span class="daily-chart__key daily-chart__key--covered"></span>Solicitudes cubiertas
        (objetivo, 70 %)
      </li>
      <li>
        <span class="daily-chart__key daily-chart__key--avoided"></span>Vehículos evitados
        (objetivo, 15 %)
      </li>
      <li>
        <span class="daily-chart__key daily-chart__key--gap"></span>Sin simular (fin de semana o
        festivo)
      </li>
      <li>
        <ion-icon class="daily-chart__rain-icon" [icon]="rainIcon" aria-hidden="true" />Lluvia
      </li>
    </ul>
  `,
  styleUrl: './daily-chart.scss',
})
export class DailyChart {
  readonly days = input.required<readonly DailySimulationDay[]>();

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly rainIcon = waterOutline;

  readonly chart = computed(() => dailyChart(this.days(), { width: WIDTH, height: HEIGHT }));
  readonly label = computed(() => dailyChartLabel(this.days()));

  protected dateOf(date: string): string {
    return shortDate(date);
  }
}
