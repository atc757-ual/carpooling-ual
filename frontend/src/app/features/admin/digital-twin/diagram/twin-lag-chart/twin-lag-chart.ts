import { Component, computed, input } from '@angular/core';
import { lagChart, LAG_TARGET_MS } from '../twin-diagram.util';

const WIDTH = 240;
const HEIGHT = 64;

// El retraso entre el evento y el gemelo en las últimas muestras, con la línea
// del objetivo de RNF-07 (1 s). La cifra va también en texto
@Component({
  selector: 'app-twin-lag-chart',
  template: `
    <p class="text-body-s lag__summary">{{ summary() }}</p>
    @if (samples().length > 1) {
      <svg
        class="lag__chart"
        [attr.viewBox]="'0 0 ' + width + ' ' + height"
        preserveAspectRatio="none"
        role="img"
        [attr.aria-label]="label()"
      >
        <line
          class="lag__target"
          x1="0"
          [attr.x2]="width"
          [attr.y1]="chart().targetY"
          [attr.y2]="chart().targetY"
        />
        <polyline class="lag__line" [attr.points]="chart().points" />
      </svg>
      <p class="text-caption lag__legend">Línea discontinua: el objetivo, 1 s</p>
    }
  `,
  styleUrl: './twin-lag-chart.scss',
})
export class TwinLagChart {
  readonly samples = input.required<readonly number[]>();
  readonly p95Ms = input<number | null>(null);

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;

  readonly chart = computed(() => lagChart(this.samples(), WIDTH, HEIGHT));
  readonly summary = computed(() => {
    const p95 = this.p95Ms();
    if (p95 === null) {
      return 'Se mide con los eventos que llegan con el gemelo al día; aún no ha llegado ninguno.';
    }
    const verdict = p95 <= LAG_TARGET_MS ? 'dentro del objetivo' : 'por encima del objetivo';
    return `p95 de ${p95} ms: ${verdict} (1 s o menos, RNF-07).`;
  });
  readonly label = computed(() => {
    const samples = this.samples();
    return `Retraso de las últimas ${samples.length} muestras, entre ${Math.min(...samples)} y ${Math.max(...samples)} ms`;
  });
}
