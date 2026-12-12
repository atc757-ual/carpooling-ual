import { Component, computed, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ContextSwitchService } from '../../../../core/services/ui/context-switch.service';

// La pantalla de carga al pasar de la app al panel y al revés: ocupa toda la
// ventana, con el coche del arranque y el color de la parte a la que se va. El
// <output> está siempre, vacío: así el lector de pantalla anuncia el texto al
// aparecer. El coche va en línea, con las formas del splash de Android
// (drawable/splash_icon.xml), para no cargar los iconos en el paquete inicial
@Component({
  selector: 'app-context-switch-screen',
  imports: [TranslocoPipe],
  templateUrl: './context-switch-screen.html',
  styleUrl: './context-switch-screen.scss',
})
export class ContextSwitchScreen {
  protected readonly target = inject(ContextSwitchService).target;
  protected readonly labelKey = computed(() =>
    this.target() === 'admin' ? 'common.contextSwitch.toAdmin' : 'common.contextSwitch.toApp',
  );
}
