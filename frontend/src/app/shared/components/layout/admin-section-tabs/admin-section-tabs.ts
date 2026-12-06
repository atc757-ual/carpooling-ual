import { Component, input } from '@angular/core';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';
import { AdminTab } from '../../../../features/admin/admin-sections';

// La pestaña marcada es la de la ruta exacta: «En vivo» (/admin/digital-twin)
// no se marca en la Calibración (/admin/digital-twin/calibration), y los
// filtros de la URL no cuentan
const EXACT_PATH: IsActiveMatchOptions = {
  paths: 'exact',
  queryParams: 'ignored',
  matrixParams: 'ignored',
  fragment: 'ignored',
};

// Pestañas de una sección del panel que junta varias pantallas (Gemelo
// digital, Configuración), en la franja del título. Son enlaces, no un
// ion-segment: cada pestaña es una pantalla con su ruta
@Component({
  selector: 'app-admin-section-tabs',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="section-tabs" [attr.aria-label]="label()">
      @for (tab of tabs(); track tab.path) {
        <a
          class="section-tabs__link"
          [routerLink]="'/admin/' + tab.path"
          routerLinkActive="section-tabs__link--active"
          [routerLinkActiveOptions]="exactPath"
          ariaCurrentWhenActive="page"
          >{{ tab.label }}</a
        >
      }
    </nav>
  `,
  styleUrl: './admin-section-tabs.scss',
})
export class AdminSectionTabs {
  readonly tabs = input.required<readonly AdminTab[]>();
  // El nombre de la navegación para el lector de pantalla («Pantallas de Gemelo digital»)
  readonly label = input.required<string>();

  protected readonly exactPath = EXACT_PATH;
}
