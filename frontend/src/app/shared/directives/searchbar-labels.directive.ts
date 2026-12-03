import { afterRenderEffect, Directive, ElementRef, inject, input } from '@angular/core';
import { whenIonicReady } from '../utils/ionic-ready.util';

// Los nombres de un ion-searchbar en el idioma de la app (WCAG 4.1.2 y 3.1.2):
// Ionic llama al campo «search text» y al botón de borrar «reset», en inglés.
// Solo toma el aria-label del buscador si ya está al crearse, y con
// [attr.aria-label] (traducido) llega tarde. Se ponen cuando Ionic lo ha
// dibujado (es un componente sin shadow DOM: el campo y el botón están dentro)
@Directive({
  selector: 'ion-searchbar[appSearchbarLabels]',
})
export class SearchbarLabels {
  // El nombre del campo (p. ej. «Busca tu duda»)
  readonly appSearchbarLabels = input.required<string>();
  // El nombre del botón que borra lo escrito
  readonly clearLabel = input.required<string>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      const label = this.appSearchbarLabels();
      const clearLabel = this.clearLabel();
      const searchbar = this.element.nativeElement;
      void whenIonicReady(searchbar).then(() => {
        searchbar.querySelector('input')?.setAttribute('aria-label', label);
        searchbar.querySelector('.searchbar-clear-button')?.setAttribute('aria-label', clearLabel);
      });
    });
  }
}
