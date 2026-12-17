import { Injectable, signal } from '@angular/core';

// Avisa de que han cambiado los viajes del usuario: lo llaman los servicios
// que publican, cancelan, empiezan o terminan un viaje, piden o dejan una
// plaza. Quien muestra algo que depende de ellos (el coche de la navegación)
// lee version() y se vuelve a pedir solo, sin que cada pantalla se acuerde
@Injectable({ providedIn: 'root' })
export class MyTripsChangesService {
  private readonly versionState = signal(0);

  readonly version = this.versionState.asReadonly();

  notify(): void {
    this.versionState.update((version) => version + 1);
  }
}
