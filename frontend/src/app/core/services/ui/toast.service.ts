import { inject, Injectable } from '@angular/core';
import { Animation, createAnimation, ToastController } from '@ionic/angular';
import {
  alertCircleOutline,
  checkmarkCircleOutline,
  informationCircleOutline,
} from 'ionicons/icons';

type ToastKind = 'danger' | 'success' | 'info';

const TOAST_DURATION_MS = 5000;
// Punto de corte md (768px): por debajo, el aviso ocupa la cabecera
const MOBILE_QUERY = '(max-width: 767.98px)';

const ICONS: Readonly<Record<ToastKind, string>> = {
  danger: alertCircleOutline,
  success: checkmarkCircleOutline,
  info: informationCircleOutline,
};

// Como barra, el aviso aparece pegado arriba, sin el hueco de 8px de Ionic
// (respetando la muesca del sistema)
function enterAsBar(baseEl: HTMLElement): Animation {
  const wrapper = baseEl.shadowRoot?.querySelector<HTMLElement>('.toast-wrapper') ?? baseEl;
  wrapper.style.setProperty('top', '0');
  // La muesca del sistema (env) y no --ion-safe-area-top: dentro del toast
  // Ionic le da 8px aunque no haya muesca
  wrapper.style.setProperty('transform', 'translateY(env(safe-area-inset-top, 0px))');
  return createAnimation().addElement(wrapper).duration(200).fromTo('opacity', 0.01, 1);
}

// Columna blanca del formulario en las pantallas de acceso de escritorio. Solo
// vale la que tiene tamaño: al ir de una pantalla a otra quedan páginas en el
// DOM (o a medio salir) cuyo panel mide 0, y el aviso salía con ancho 0, es
// decir, invisible a partir del segundo aviso
function findFormColumn(): Element | null {
  const panels = document.querySelectorAll('.ion-page:not(.ion-page-hidden) .auth-layout__panel');
  return Array.from(panels).find((panel) => panel.getBoundingClientRect().width > 0) ?? null;
}

// El aviso ocupa esa columna de lado a lado (y no toda la ventana, que incluye
// la ilustración y la barra de desplazamiento)
function fitToColumn(toast: HTMLIonToastElement, column: Element): void {
  const { left, width } = column.getBoundingClientRect();
  toast.style.setProperty('--start', `${left}px`);
  toast.style.setProperty('--end', 'auto');
  toast.style.setProperty('--width', `${width}px`);
}

// Dónde va el aviso con el tamaño de ahora: en el móvil, barra de lado a
// lado; en escritorio, sobre la columna del formulario si la hay; si no, flota
interface ToastPlacement {
  isMobile: boolean;
  column: Element | null;
}

function placeToast(): ToastPlacement {
  const isMobile = globalThis.matchMedia?.(MOBILE_QUERY).matches ?? false;
  return { isMobile, column: isMobile ? null : findFormColumn() };
}

function shapeOf({ isMobile, column }: ToastPlacement): string {
  if (isMobile) {
    return 'mobile';
  }
  return column ? 'column' : 'floating';
}

// Avisos breves arriba de la pantalla (ion-toast), con los colores de la guía:
// rojo tintado para los errores de la API, verde para lo que ha ido bien y
// azul para explicar algo (p. ej. por qué un botón aún no funciona). Se
// muestra uno a la vez, desaparece a los 5 s y se cierra al tocarlo. Es una
// barra arriba (en el móvil, de lado a lado; en las pantallas de acceso de
// escritorio, sobre la columna del formulario); en el resto flota con borde, y
// cambia de forma o de sitio si cambia el tamaño de la ventana. Los errores de
// cada campo siguen bajo su campo
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly toastController = inject(ToastController);
  private current: HTMLIonToastElement | null = null;

  showError(message: string): Promise<void> {
    return this.show(message, 'danger');
  }

  showSuccess(message: string): Promise<void> {
    return this.show(message, 'success');
  }

  showInfo(message: string): Promise<void> {
    return this.show(message, 'info');
  }

  private async show(message: string, kind: ToastKind): Promise<void> {
    await this.current?.dismiss();
    const placement = placeToast();
    const { column } = placement;
    const isBar = shapeOf(placement) !== 'floating';
    this.current = await this.toastController.create({
      message,
      duration: TOAST_DURATION_MS,
      position: 'top',
      icon: ICONS[kind],
      cssClass: [`toast--${kind}`, isBar ? 'toast--bar' : 'toast--floating'],
      enterAnimation: isBar ? enterAsBar : undefined,
      // Lo anuncia Ionic (role="status" con aria-live="polite" en su interior),
      // también los errores: con otro role encima («alert» o «status»), NVDA lo
      // decía dos veces (prueba con NVDA, 04/12/2026)
    });
    if (column) {
      fitToColumn(this.current, column);
    }
    // Se cierra al tocarlo (sin «×»): en el móvil tapa la cabecera. No con el
    // gesto de deslizar de Ionic, que lo separa 8px del borde de arriba
    const toast = this.current;
    toast.addEventListener('click', () => void toast.dismiss());
    this.followResize(toast, { message, kind, shape: shapeOf(placement) });
    await toast.present();
  }

  // Mientras se ve, sigue los cambios de tamaño de la ventana: si le toca otra
  // forma (p. ej. al pasar de escritorio a móvil), se vuelve a mostrar con
  // ella; si no, se recoloca sobre la columna del formulario, que se ha movido
  private followResize(
    toast: HTMLIonToastElement,
    shown: { message: string; kind: ToastKind; shape: string },
  ): void {
    const handleResize = (): void => {
      const placement = placeToast();
      if (shapeOf(placement) !== shown.shape) {
        stopFollowing();
        void this.show(shown.message, shown.kind);
      } else if (placement.column) {
        fitToColumn(toast, placement.column);
      }
    };
    const stopFollowing = (): void => globalThis.removeEventListener('resize', handleResize);
    globalThis.addEventListener('resize', handleResize);
    toast.addEventListener('ionToastWillDismiss', stopFollowing);
  }
}
