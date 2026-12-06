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
