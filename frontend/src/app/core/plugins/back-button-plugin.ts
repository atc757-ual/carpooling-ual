import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { IonRouterOutlet } from '@ionic/angular/ion-router-outlet';

// Antes que las pantallas de Ionic (0), que vuelven atrás y dejan pasar la
// pulsación sin esperar a saber si pudieron; después de las ventanas abiertas
// (100) y del menú (99), que la atienden ellas
export const BACK_PRIORITY = 1;

interface BackButtonDetail {
  register(
    priority: number,
    handler: (processNextHandler: () => void) => void | Promise<void>,
  ): void;
}

// Lo que se pregunta a cada ion-router-outlet: si puede volver atrás
export type TrackedOutlet = Pick<IonRouterOutlet, 'canGoBack'>;

// El botón atrás del sistema en la app Android. Con @capacitor/app, Ionic lo
// recibe y vuelve a la pantalla anterior o cierra la ventana abierta. Aquí se
// decide antes que Ionic: si alguna pantalla (la de la app o la de las
// pestañas) puede volver atrás, se deja a Ionic; si no, se sale de la app, como
// en el resto de apps de Android. No se deja para después de Ionic porque
// Ionic pasa siempre la pulsación al siguiente, también cuando ha vuelto
// atrás, y la app se cerraba en cualquier pantalla. En la web no hace nada.
// Como servicio, se sustituye fácilmente en los tests
@Injectable({ providedIn: 'root' })
export class BackButtonPlugin {
  private readonly document = inject(DOCUMENT);
  private readonly outlets = new Set<TrackedOutlet>();

  exitAtRoot(): void {
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    this.document.addEventListener('ionBackButton', (event) => {
      const { detail } = event as CustomEvent<BackButtonDetail>;
      detail.register(BACK_PRIORITY, (processNextHandler) => {
        if (this.canGoBack()) {
          processNextHandler();
          return;
        }
        return this.exitApp();
      });
    });
  }

  // Cada ion-router-outlet se apunta al crearse y se borra al destruirse
  trackOutlet(outlet: TrackedOutlet, destroyRef: DestroyRef): void {
    this.outlets.add(outlet);
    destroyRef.onDestroy(() => this.outlets.delete(outlet));
  }

  canGoBack(): boolean {
    return [...this.outlets].some((outlet) => outlet.canGoBack());
  }

  exitApp(): Promise<void> {
    return App.exitApp();
  }
}
