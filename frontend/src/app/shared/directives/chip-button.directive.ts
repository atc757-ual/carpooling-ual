import { Directive, ElementRef, inject } from '@angular/core';

// Un ion-chip que se pulsa (un filtro, quitar un filtro) como botón: ion-chip
// no es un botón (no recibe el foco con Tab ni tiene rol), así que se le da
// el rol, el foco y las teclas de un botón (Intro y Espacio). WCAG 2.1.1 y
// 4.1.2; lo encontró axe en la pasada del 29/11/2026
@Directive({
  selector: 'ion-chip[appChipButton]',
  host: {
    role: 'button',
    tabindex: '0',
    '(keydown.enter)': 'handleKey($event)',
    '(keydown.space)': 'handleKey($event)',
  },
})
export class ChipButton {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  // Espacio no desplaza la página; ninguna de las dos se repite al mantenerla
  handleKey(event: Event): void {
    event.preventDefault();
    if ((event as KeyboardEvent).repeat) {
      return;
    }
    this.element.nativeElement.click();
  }
}
