import { Component, input } from '@angular/core';

// push y location: los dos pasos de la ventana de permisos (y location, en
// «Usar mi ubicación»); trip-end: el enlace de un viaje compartido que ya no
// sirve; search-start: Resultados antes de buscar; add-vehicle: Publicar sin
// vehículo; offline: «Sin conexión con el servidor»
export type IllustrationKind =
  'push' | 'location' | 'trip-end' | 'search-start' | 'add-vehicle' | 'offline';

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
