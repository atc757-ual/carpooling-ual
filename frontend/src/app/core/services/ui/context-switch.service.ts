import { inject, Injectable, signal } from '@angular/core';
// Por su entrada suelta, como en app.ts: se usa en el arranque, y el índice de
// '@ionic/angular' metería todos los componentes en el paquete inicial
import { NavController } from '@ionic/angular/nav-controller';
import { ADMIN_PATH, HOME_PATH } from '../../guards/redirect-paths';
import { AppContext } from './app-context.service';

// Lo que se espera a que la pantalla de carga se pinte antes de navegar, para
// que no se vea el cambio por debajo
export const COVER_MS = 50;
// Lo menos que se ve: con el código ya descargado, el cambio es inmediato y
// sin esto la pantalla sería un parpadeo
export const MIN_VISIBLE_MS = 700;
// Lo más que espera: si la otra parte no llega (sin red), no deja la app tapada
export const MAX_VISIBLE_MS = 10_000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// El paso entre la app y el panel de administración sin cerrar sesión, con una
// pantalla de carga encima (app-context-switch-screen, en la raíz)
@Injectable({ providedIn: 'root' })
export class ContextSwitchService {
  private readonly navController = inject(NavController);

  private readonly currentTarget = signal<AppContext | null>(null);
  // La parte a la que se va, o null si no se está cambiando
  readonly target = this.currentTarget.asReadonly();

  async switchTo(context: AppContext): Promise<void> {
    if (this.currentTarget() !== null) {
      return;
    }
    this.currentTarget.set(context);
    try {
      await Promise.all([
        Promise.race([this.navigate(context), delay(MAX_VISIBLE_MS)]),
        delay(MIN_VISIBLE_MS),
      ]);
    } finally {
      this.currentTarget.set(null);
    }
  }

  private async navigate(context: AppContext): Promise<void> {
    await delay(COVER_MS);
    if (context === 'admin') {
      // Hacia delante: el botón atrás de Android vuelve a la app
      await this.navController.navigateForward(ADMIN_PATH);
    } else {
      await this.navController.navigateRoot(HOME_PATH);
    }
  }
}
