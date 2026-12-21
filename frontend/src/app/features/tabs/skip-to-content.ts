// «Saltar al contenido» (WCAG 2.4.1): el foco pasa del menú de escritorio al
// título de la pantalla; desde ahí, el siguiente Tab ya es del contenido. Sin
// título en la franja, a lo primero que haya después de ella
export function focusPageContent(chrome: HTMLElement): void {
  const target =
    chrome.querySelector<HTMLElement>('.greeting-bar h1') ??
    (chrome.nextElementSibling as HTMLElement | null);
  if (!target) return;
  // Un título no recibe el foco por sí solo; -1 no lo añade al recorrido
  target.tabIndex = -1;
  target.focus();
}
