import { Component, input } from '@angular/core';
import { translate, TranslocoPipe } from '@jsverse/transloco';

// La ruta dentro de un texto (una línea con el código y el día, la opción de
// un desplegable): «Roquetas de Mar a Campus UAL», con lo que haya
export function routeLine(origin: string | null, destination: string | null): string {
  return origin && destination
    ? translate('common.routeFromTo', { origin, destination })
    : (origin ?? destination ?? '');
}

// «Origen → Destino» (o «23:40 → 23:50»): la flecha solo se ve, y el lector
// de pantalla oye «Origen a Destino» en vez de «flecha derecha» (WCAG 1.3.1)
@Component({
  selector: 'app-route-text',
  imports: [TranslocoPipe],
  template: `{{ from() }}<span aria-hidden="true"> → </span
    ><span class="visually-hidden"> {{ 'common.routeTo' | transloco }} </span>{{ to() }}`,
})
export class RouteText {
  readonly from = input.required<string>();
  readonly to = input.required<string>();
}
