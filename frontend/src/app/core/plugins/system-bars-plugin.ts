import { Injectable } from '@angular/core';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

// Color de los iconos de las barras del sistema de la app Android (la hora y
// la batería arriba, la barra de navegación abajo). Sin indicarlo, Capacitor
// sigue el modo del móvil y no el de la app: con el móvil en oscuro y la app en
// claro, los iconos salen blancos sobre fondo blanco. En la web no hace nada.
// Como servicio, se sustituye fácilmente en los tests
@Injectable({ providedIn: 'root' })
export class SystemBarsPlugin {
  async matchTheme(isDark: boolean): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    // Dark: iconos claros sobre fondo oscuro; Light: iconos oscuros sobre claro
    await this.setStyle(isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light);
  }

  setStyle(style: SystemBarsStyle): Promise<void> {
    return SystemBars.setStyle({ style });
  }
}
