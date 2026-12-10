import { Component, input } from '@angular/core';

// push y location: los dos pasos de la ventana de permisos
export type IllustrationKind = 'push' | 'location';

// Los dibujos de la app, en la plantilla y no como <img>: se pintan con los
// colores del tema por rol, así que cambian solos en el modo oscuro, y
// comparten una sola hoja de estilos. Decorativos (aria-hidden): el texto de
// al lado ya dice lo mismo. Hasta 240px de ancho y centrados; quien lo usa
// puede hacerlo más pequeño con su propia clase
@Component({
  selector: 'app-illustration',
  templateUrl: './illustration.html',
  styleUrl: './illustration.scss',
  host: { 'aria-hidden': 'true' },
})
export class Illustration {
  readonly kind = input.required<IllustrationKind>();
}
