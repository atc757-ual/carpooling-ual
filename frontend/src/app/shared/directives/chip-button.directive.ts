import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';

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

  constructor() {
    // Sin la onda gris al pulsarlo (el ripple de Android, dentro del chip): el
    // chip elegido ya cambia de color, y la onda dejaba un sombreado que no
    // casaba con el resto de botones. Solo en los chips, no en toda la app
    afterNextRender(() => this.removeRipple());
  }

  // Ionic pinta el chip (y su onda) un poco después que Angular: se reintenta
  // en los siguientes fotogramas hasta encontrarla (como mucho, medio segundo)
  private removeRipple(attempt = 0): void {
    const ripple = this.element.nativeElement.shadowRoot?.querySelector('ion-ripple-effect');
    if (ripple) {
      ripple.remove();
    } else if (attempt < 30) {
      requestAnimationFrame(() => this.removeRipple(attempt + 1));
    }
  }

  // Espacio no desplaza la página; ninguna de las dos se repite al mantenerla
  handleKey(event: Event): void {
    event.preventDefault();
    if ((event as KeyboardEvent).repeat) {
      return;
    }
    this.element.nativeElement.click();
  }
}
