import { Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

// La ruta de una fila de viaje en dos líneas: «Hacia Campus UAL · Parking P1»
// en negrita (lo que se busca de un vistazo) y, debajo, en gris y más
// pequeño, «Desde Calle …» (distingue dos viajes al mismo sitio). Con
// «Origen → Destino» en una línea, en el móvil se partía por cualquier sitio.
// Con detail, ese dato sigue al origen en la misma línea gris («… · 1 de 1
// libres»)
@Component({
  selector: 'app-route-lines',
  imports: [TranslocoPipe],
  template: `
    <span class="route-lines__to">{{ 'common.routeTowards' | transloco: { place: to() } }}</span>
    <span class="route-lines__from text-body-s text-color-muted"
      >{{ 'common.routeFromPlace' | transloco: { place: from() } }}
      @if (detail(); as detail) {
        · {{ detail }}
      }
    </span>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
    }

    .route-lines__to {
      font-weight: var(--font-weight-semibold);
    }
  `,
})
export class RouteLines {
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly detail = input<string | null>(null);
}
