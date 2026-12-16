// Si el foco se ha perdido: el control que lo tenía ha desaparecido (p. ej. el
// botón «Siguiente» al cambiar de paso) y el navegador lo deja en el body. El
// lector de pantalla se queda callado y con Tab se vuelve al principio
export function isFocusLost(document: Document): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

// Pone el foco en un elemento que no es un control (un título, un paso, un
// aviso): con tabindex="-1", para que lo reciba sin entrar en el orden de Tab
export function focusStatic(element: HTMLElement): void {
  if (!element.hasAttribute('tabindex')) {
    element.setAttribute('tabindex', '-1');
  }
  element.focus({ preventScroll: true });
}

// Fotogramas que se espera a que Ionic monte el botón interno de un ion-button
const FOCUS_ATTEMPTS = 10;

// El foco en un ion-button: va a su botón interno (el del host no lo recibe),
// que Ionic monta unos fotogramas después de que Angular pinte el botón (y,
// en la hoja del móvil, después de que la hoja vuelva a pintar su contenido):
// se busca en cada fotograma
export function focusIonButton(
  findButton: () => HTMLElement | null | undefined,
  attemptsLeft = FOCUS_ATTEMPTS,
): void {
  const inner = findButton()?.shadowRoot?.querySelector<HTMLElement>('button');
  if (inner) {
    inner.focus();
    return;
  }
  if (attemptsLeft > 0) {
    requestAnimationFrame(() => focusIonButton(findButton, attemptsLeft - 1));
  }
}
