import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';

// El texto del primer título de una ventana, o null si no tiene
export function findDialogTitle(modal: Element): string | null {
  const text = modal.querySelector('h1, h2')?.textContent?.replaceAll(/\s+/g, ' ').trim();
  return text || null;
}

// El diálogo de una ventana de Ionic (en su shadow DOM). Sin importar la
// cabecera común (nameDialog): metería Ionic entero en el paquete inicial
function dialogOf(modal: Element): Element | null | undefined {
  return modal.shadowRoot?.querySelector('[role="dialog"]');
}

// Toda ventana que se abre lleva nombre (WCAG 4.1.2): sin él, el lector solo
// dice «diálogo». La cabecera común (app-modal-header) ya pone el suyo; las
// que no la usan (permisos, confirmaciones…) toman el de su primer título
@Injectable({ providedIn: 'root' })
export class DialogNameService {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  start(): void {
    const handlePresented = (event: Event): void => {
      const modal = event.target;
      if (!(modal instanceof Element)) {
        return;
      }
      const dialog = dialogOf(modal);
      const title = findDialogTitle(modal);
      if (dialog && title && !dialog.getAttribute('aria-label')) {
        dialog.setAttribute('aria-label', title);
      }
    };
    this.document.addEventListener('ionModalDidPresent', handlePresented);
    this.destroyRef.onDestroy(() =>
      this.document.removeEventListener('ionModalDidPresent', handlePresented),
    );
  }
}
