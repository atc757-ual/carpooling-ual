import { Component, computed, input } from '@angular/core';
import { encode } from 'uqr';

// Margen blanco alrededor, en módulos: el que pide la norma para poder leerlo
const QUIET_ZONE = 4;

// Código QR en SVG, un cuadrado por módulo negro. Siempre negro sobre blanco,
// también en el modo oscuro: muchas cámaras no leen un QR con los colores al
// revés
@Component({
  selector: 'app-qr-code',
  template: `
    <svg
      role="img"
      shape-rendering="crispEdges"
      [attr.aria-label]="label()"
      [attr.viewBox]="'0 0 ' + qr().size + ' ' + qr().size"
    >
      <rect width="100%" height="100%" fill="#fff" />
      <path fill="#000" [attr.d]="path()" />
    </svg>
  `,
  styles: `
    :host,
    svg {
      display: block;
      width: 100%;
    }
  `,
})
export class QrCode {
  readonly value = input.required<string>();
  readonly label = input.required<string>();

  protected readonly qr = computed(() => encode(this.value(), { ecc: 'M', border: QUIET_ZONE }));
  protected readonly path = computed(() =>
    this.qr()
      .data.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : '')))
      .join(''),
  );
}
