import { DOCUMENT, DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { focusStatic, isFocusLost } from '../../../shared/utils/lost-focus.util';

// Cada cuánto y cuántas veces se busca el título: Ionic muestra la pantalla
// nueva al terminar su transición, no al terminar la navegación
const RETRY_MS = 100;
const MAX_TRIES = 15;
// Cuánto se vigila el título con el foco por si lo sustituye el definitivo (3 s)
const WATCH_CHECKS = 30;

// Lo que hace de título de la pantalla: un h1 o su equivalente ARIA
const HEADING_SELECTOR = 'h1, [role="heading"][aria-level="1"]';

// El título de la pantalla que se está viendo: entre los h1 visibles (Ionic
// deja las pantallas anteriores ocultas, y las pestañas tienen uno para
// escritorio y otro para el móvil), el de la pantalla más interior (una
// pantalla de una pestaña antes que la cabecera común de las pestañas)
export function findScreenHeading(root: ParentNode): HTMLElement | null {
  const visible = Array.from(root.querySelectorAll<HTMLElement>(HEADING_SELECTOR)).filter(isShown);
  let best: HTMLElement | null = null;
  let bestDepth = -1;
  for (const heading of visible) {
    const depth = pageDepth(heading);
    if (depth > bestDepth) {
      best = heading;
      bestDepth = depth;
    }
  }
  return best;
}

// Visible y no escondido para el lector (el h1 «solo para lectores» con
// .visually-hidden cuenta como visible)
function isShown(element: HTMLElement): boolean {
  return isRendered(element) && element.closest('[aria-hidden="true"]') === null;
}

// checkVisibility no existe en Safari anterior a la 17.4: entonces, si ocupa
// algún sitio en la página (con display: none no ocupa ninguno)
function isRendered(element: HTMLElement): boolean {
  return typeof element.checkVisibility === 'function'
    ? element.checkVisibility()
    : element.getClientRects().length > 0;
}

function pageDepth(element: HTMLElement): number {
  let depth = 0;
  let page = element.closest('.ion-page');
  while (page !== null) {
    depth++;
    page = page.parentElement?.closest('.ion-page') ?? null;
  }
  return depth;
}

// Al cambiar de pantalla, el foco va a su título: el lector de pantalla
// anuncia dónde se ha llegado (WCAG 2.4.3 y 4.1.3). En una SPA el navegador no
// avisa del cambio, y Ionic solo mira el primer h1 (en las pestañas, el de
// escritorio, oculto en el móvil). No en la primera carga (la anuncia el
// navegador), ni si solo cambian los parámetros (filtros de una lista), ni
// con una ventana abierta, que tiene su propio foco
@Injectable({ providedIn: 'root' })
export class ScreenFocusService {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private lastPath: string | null = null;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;

  start(): void {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => this.handleNavigation(event.urlAfterRedirects));
  }

  private handleNavigation(url: string): void {
    const path = url.split(/[?#]/)[0];
    const isFirst = this.lastPath === null;
    const isSamePath = path === this.lastPath;
    this.lastPath = path;
    if (isFirst || isSamePath) {
      return;
    }
    this.focusHeading(0);
  }

  private focusHeading(tries: number): void {
    if (this.pendingTimer !== null) {
      clearTimeout(this.pendingTimer);
    }
    this.pendingTimer = setTimeout(() => {
      this.pendingTimer = null;
      // Con una ventana abierta, o si ya se ha puesto el foco en algo (se
      // empezó a escribir, o la pantalla lo lleva a un campo): no se mueve.
      // App lo quita al empezar cada navegación, así que lo que haya es nuevo
      if (
        this.document.querySelector('ion-modal.show-modal') !== null ||
        !isFocusLost(this.document)
      ) {
        return;
      }
      const heading = findScreenHeading(this.document);
      if (heading === null) {
        if (tries + 1 < MAX_TRIES) {
          this.focusHeading(tries + 1);
        }
        return;
      }
      focusStatic(heading);
      this.followReplacement(heading, 0);
    }, RETRY_MS);
  }

  // Mientras carga, la pantalla tiene un título provisional que se cambia por
  // el definitivo al llegar los datos (p. ej. «Tu solicitud» → «Viajas · Hoy
  // · 23:40»): si el foco estaba en él, se pierde y el lector se calla. Se
  // vigila un rato (quitar el elemento con el foco no avisa con focusout en
  // Chrome) y, si desaparece con el foco, se busca el título nuevo. Una
  // navegación nueva lo corta (comparten el temporizador)
  private followReplacement(heading: HTMLElement, checks: number): void {
    this.pendingTimer = setTimeout(() => {
      this.pendingTimer = null;
      if (heading.isConnected) {
        if (heading === this.document.activeElement && checks + 1 < WATCH_CHECKS) {
          this.followReplacement(heading, checks + 1);
        }
        return;
      }
      if (isFocusLost(this.document)) {
        this.focusHeading(0);
      }
    }, RETRY_MS);
  }
}
