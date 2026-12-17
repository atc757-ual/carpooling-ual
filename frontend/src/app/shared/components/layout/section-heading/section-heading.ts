import { TranslocoPipe } from '@jsverse/transloco';
import { Component, inject, input } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TabHeading } from '../../../../core/models/tab-heading.model';

// Título y subtítulo de una lista larga en el móvil (Buscar, Tus viajes,
// Mensajes, Notificaciones), dentro de su ion-content: se desplaza con el
// contenido, como el resto de la página. En escritorio no se ve: ahí va la
// franja fija de las pestañas. Los toma del data de la ruta ({ heading })
@Component({
  selector: 'app-section-heading',
  imports: [TranslocoPipe],
  host: { class: 'ion-hide-md-up' },
  template: `
    @if (title(); as title) {
      <h1 class="section-heading__title">{{ title }}</h1>
      @if (subtitle(); as subtitle) {
        <p class="section-heading__subtitle text-body-s text-color-muted">{{ subtitle }}</p>
      }
    } @else if (heading; as heading) {
      <h1 class="section-heading__title">{{ heading.title | transloco }}</h1>
      @if (heading.subtitle) {
        <p class="section-heading__subtitle text-body-s text-color-muted">
          {{ heading.subtitle | transloco }}
        </p>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      // Como la franja fija: blanca, con su línea debajo, 16px arriba y abajo y
      // el margen de la página a los lados
      padding: var(--space-base) var(--page-gutter);
      border-bottom: var(--border-width-s) solid var(--color-border-subtle);
      background: var(--color-surface);
    }

    // Como el título de la franja en el móvil
    .section-heading__title {
      margin: 0;
      font-family: var(--font-family-heading);
      font-size: var(--font-size-page-title);
      font-weight: var(--font-weight-semibold);
      line-height: var(--line-height-title);
    }

    .section-heading__subtitle {
      margin: 0;
    }
  `,
})
export class SectionHeading {
  // Un título que cambia con la pantalla (ya traducido), en lugar del de la
  // ruta: p. ej. Inicio, según haya viaje o no
  readonly title = input<string | null>(null);
  readonly subtitle = input<string | null>(null);

  // Solo en las listas que lo desplazan con el contenido: en las demás rutas
  // la franja fija ya muestra el título (si no, salía repetido, p. ej. en la
  // conversación de Mensajes en el móvil)
  protected readonly heading = ((): TabHeading | null => {
    const heading =
      (inject(ActivatedRoute).snapshot.data['heading'] as TabHeading | undefined) ?? null;
    return heading?.scrollsWithContent ? heading : null;
  })();
}
