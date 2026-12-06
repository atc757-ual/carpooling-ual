import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';

// La opción elegida de un desplegable de ion-select (o la primera si no hay
// ninguna elegida)
export function findSelectOption(popover: Element): HTMLElement | null {
  if (!popover.querySelector('ion-select-popover')) {
    return null;
  }
  return (
    popover.querySelector<HTMLElement>('ion-radio.radio-checked') ??
    popover.querySelector<HTMLElement>('ion-radio')
  );
}

// Al abrir el desplegable de un ion-select, el foco va a su opción elegida
// (WCAG 2.4.3): Ionic lo deja en el propio desplegable y hacía falta un Tab
// para llegar a las opciones (las flechas no hacían nada hasta entonces). Se
// espera una vuelta: justo después de avisar de que se ha abierto, Ionic pone
// el foco en el desplegable
@Injectable({ providedIn: 'root' })
export class SelectFocusService {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  start(): void {
    const handlePresented = (event: Event): void => {
      const option = event.target instanceof Element ? findSelectOption(event.target) : null;
      if (option) {
        setTimeout(() => option.focus());
      }
    };
    this.document.addEventListener('ionPopoverDidPresent', handlePresented);
    this.destroyRef.onDestroy(() =>
      this.document.removeEventListener('ionPopoverDidPresent', handlePresented),
    );
  }
}
