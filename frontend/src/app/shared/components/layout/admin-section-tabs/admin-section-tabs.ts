import { Component, input, signal } from '@angular/core';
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
    <nav
      #nav
      class="section-tabs"
      [class.section-tabs--more-start]="hasMoreStart()"
      [class.section-tabs--more-end]="hasMoreEnd()"
      [attr.aria-label]="label()"
      (scroll)="updateEdges(nav)"
      (window:resize)="updateEdges(nav)"
    >
      @for (tab of tabs(); track tab.path) {
        <a
          #link
          class="section-tabs__link"
          [routerLink]="'/admin/' + tab.path"
          routerLinkActive="section-tabs__link--active"
          [routerLinkActiveOptions]="exactPath"
          ariaCurrentWhenActive="page"
          (isActiveChange)="handleActive($event, link)"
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
  // Si quedan pestañas fuera a un lado, ese borde se difumina: se ve que hay más
  readonly hasMoreStart = signal(false);
  readonly hasMoreEnd = signal(false);

  updateEdges(nav: HTMLElement): void {
    const hidden = nav.scrollWidth - nav.clientWidth;
    this.hasMoreStart.set(nav.scrollLeft > 1);
    this.hasMoreEnd.set(nav.scrollLeft < hidden - 1);
  }

  // Si la fila se desliza, la pestaña marcada se pone a la vista (centrada)
  // al marcarse: en Calibración no hay que buscarla deslizando
  handleActive(isActive: boolean, link: HTMLElement): void {
    const nav = link.parentElement;
    if (isActive && nav) {
      nav.scrollLeft = link.offsetLeft - nav.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
    }
    if (nav) {
      this.updateEdges(nav);
    }
  }
}
