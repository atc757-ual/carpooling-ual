import { AnimationBuilder, createAnimation, iosTransitionAnimation } from '@ionic/core/components';

// El punto de corte md de theme/_breakpoints.scss
const DESKTOP_QUERY = '(min-width: 768px)';

// La animación al cambiar de pantalla. Solo en el iPhone (menos de 768px), la
// de iOS, que acompaña al gesto de volver deslizando desde el borde. En el
// resto, ninguna: la de Android hacía subir solo las pantallas que se abren
// encima (Mi perfil, Ayuda…) y no las pestañas, y desde 768px el menú y la
// franja van dentro de cada pantalla (tabs-chrome.ts), así que la de iOS en un
// iPad, o en una pestaña que se abrió como iPhone y luego se ensanchó, movía
// también el menú hacia el lado. El ancho se mira en cada cambio
export function pageTransition(isIos: boolean): AnimationBuilder {
  return (baseEl, opts) => {
    if (isIos && !globalThis.matchMedia?.(DESKTOP_QUERY).matches) {
      return iosTransitionAnimation(baseEl, opts);
    }
    // Sin movimiento: solo se muestra la que entra
    return createAnimation()
      .addElement(ionPage(opts.enteringEl))
      .beforeRemoveClass('ion-page-invisible');
  };
}

// El elemento de la pantalla que Ionic anima (la propia, o el .ion-page de dentro)
function ionPage(element: HTMLElement): HTMLElement {
  if (element.classList.contains('ion-page')) return element;
  return element.querySelector<HTMLElement>('.ion-page') ?? element;
}
