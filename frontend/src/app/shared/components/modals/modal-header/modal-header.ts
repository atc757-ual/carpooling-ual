import { translate } from '@jsverse/transloco';
import { afterRenderEffect, Component, ElementRef, inject, input, output } from '@angular/core';
import { IonButton, IonButtons, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { arrowBack, close } from 'ionicons/icons';
import { whenIonicReady } from '../../../utils/ionic-ready.util';

// Cuántas veces y cada cuánto se busca la ventana para ponerle el nombre
const NAME_TRIES = 10;
const NAME_RETRY_MS = 50;

// Cabecera común de las ventanas: el título a la izquierda y la ✕ de cerrar
// (clases .modal-header y .modal-close-button de theme/_components.scss). El
// contenido va debajo, en un .modal-body, que lleva su propio scroll
@Component({
  selector: 'app-modal-header',
  // Sin caja propia: el ion-header queda como hijo directo de la ventana
  host: { style: 'display: contents' },
  imports: [IonButton, IonButtons, IonHeader, IonIcon, IonTitle, IonToolbar],
  templateUrl: './modal-header.html',
})
export class ModalHeader {
  readonly title = input.required<string>();
  // El texto de la ✕ para los lectores de pantalla (las pantallas traducidas
  // pasan el suyo)
  readonly closeLabel = input(translate('common.close'));
  // Sin la ✕ cuando la ventana se cierra con su propio botón (p. ej.
  // «Entendido» en los textos legales)
  readonly hasClose = input(true);
  readonly closed = output<void>();
  // Con un paso anterior dentro de la ventana: la flecha a la izquierda
  readonly hasBack = input(false);
  readonly backLabel = input(translate('common.back'));
  readonly back = output<void>();

  protected readonly closeIcon = close;
  protected readonly backIcon = arrowBack;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // El título es el nombre de la ventana (WCAG 4.1.2): sin él, el lector solo
    // decía «diálogo». El role="dialog" está en el shadow DOM de ion-modal
    // (aria-labelledby no cruza esa frontera), así que se le pone el título en
    // aria-label; Ionic no lo pasa desde fuera una vez creada la ventana
    afterRenderEffect(() => this.nameWindow(this.title(), 0));
  }

  // Con ModalController, la cabecera se dibuja antes de entrar en la ventana:
  // se reintenta unas pocas veces hasta encontrarla
  private nameWindow(title: string, tries: number): void {
    const modal = this.host.nativeElement.closest('ion-modal');
    if (modal) {
      void whenIonicReady(modal).then(() => nameDialog(modal, title));
    } else if (tries < NAME_TRIES) {
      setTimeout(() => this.nameWindow(title, tries + 1), NAME_RETRY_MS);
    }
  }
}

// Pone el nombre al diálogo de una ventana de Ionic, si lo encuentra
export function nameDialog(modal: HTMLElement, title: string): void {
  modal.shadowRoot?.querySelector('[role="dialog"]')?.setAttribute('aria-label', title);
}
