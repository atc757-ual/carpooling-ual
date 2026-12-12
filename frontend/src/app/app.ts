import { afterNextRender, Component, DestroyRef, inject, OnInit, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
// Entradas sueltas de Ionic, como en app.config.ts: el índice de
// '@ionic/angular' metería todos los componentes en el paquete inicial
import { IonApp } from '@ionic/angular/ion-app';
import { IonRouterOutlet } from '@ionic/angular/ion-router-outlet';
import { filter } from 'rxjs';
import { BackButtonPlugin } from './core/plugins/back-button-plugin';
import { DialogNameService } from './core/services/ui/dialog-name.service';
import { ScreenFocusService } from './core/services/ui/screen-focus.service';
import { SelectFocusService } from './core/services/ui/select-focus.service';
import { ThemeService } from './core/services/ui/theme.service';
import { ContextSwitchScreen } from './shared/components/layout/context-switch-screen/context-switch-screen';

// Raíz de la aplicación: el contenedor de Ionic y el router, donde se cargan
// las pantallas de cada ruta (app.routes.ts)
@Component({
  selector: 'app-root',
  imports: [ContextSwitchScreen, IonApp, IonRouterOutlet],
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly theme = inject(ThemeService);
  private readonly outlet = viewChild.required(IonRouterOutlet);

  constructor() {
    // Al cambiar de pantalla se quita el foco (p. ej. de la flecha «Volver»):
    // Ionic oculta la pantalla que se va con aria-hidden y el navegador avisa
    // si el foco se queda dentro de algo oculto para los lectores de pantalla
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => (document.activeElement as HTMLElement | null)?.blur());
    // Y al llegar, al título de la pantalla nueva, para que se anuncie
    inject(ScreenFocusService).start();
    // Y al abrir un desplegable de opciones, a la opción elegida
    inject(SelectFocusService).start();
    // Y toda ventana que se abre, con su nombre para el lector de pantalla
    inject(DialogNameService).start();
    // Y el botón atrás del sistema en Android, que en la pantalla inicial sale.
    // Necesita saber si esta pantalla puede volver atrás
    const backButton = inject(BackButtonPlugin);
    backButton.exitAtRoot();
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => backButton.trackOutlet(this.outlet(), destroyRef));
  }

  // El modo claro u oscuro que eligió el usuario en Perfil, si eligió alguno
  ngOnInit(): void {
    void this.theme.restore();
  }
}
