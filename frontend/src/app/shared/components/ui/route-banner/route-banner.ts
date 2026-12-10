import { Component } from '@angular/core';

// La franja de Buscar en escritorio: el origen, la ruta con el coche y el
// punto de llegada junto al campus, de izquierda a derecha como Origen →
// Destino. En la plantilla y no como <img>, para pintarla con los colores del
// tema por rol (cambia sola en el modo oscuro). Decorativa
@Component({
  selector: 'app-route-banner',
  templateUrl: './route-banner.html',
  styleUrl: './route-banner.scss',
  host: { 'aria-hidden': 'true' },
})
export class RouteBanner {}
