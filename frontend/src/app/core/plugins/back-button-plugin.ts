import { DOCUMENT, inject, Injectable } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

// La prioridad más baja: Ionic llama antes a las ventanas abiertas (100) y a
// las pantallas que pueden volver atrás (0); esta solo llega si nadie lo hizo
export const EXIT_PRIORITY = -1;

interface BackButtonDetail {
  register(priority: number, handler: () => void | Promise<void>): void;
}

// El botón atrás del sistema en la app Android. Con @capacitor/app, Ionic lo
// recibe y vuelve a la pantalla anterior o cierra la ventana abierta; en la
// pantalla inicial no hace nada, así que aquí se sale de la app, como en el
// resto de apps de Android. En la web no hace nada. Como servicio, se
// sustituye fácilmente en los tests
@Injectable({ providedIn: 'root' })
export class BackButtonPlugin {
  private readonly document = inject(DOCUMENT);

  exitAtRoot(): void {
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    this.document.addEventListener('ionBackButton', (event) => {
      const { detail } = event as CustomEvent<BackButtonDetail>;
      detail.register(EXIT_PRIORITY, () => this.exitApp());
    });
  }

  exitApp(): Promise<void> {
    return App.exitApp();
  }
}
