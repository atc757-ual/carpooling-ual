// Deja el foco perdido (en el body), como cuando desaparece el control que lo
// tenía. blur() no basta: si otro spec dejó el foco dentro del shadow DOM de un
// componente de Ionic (p. ej. ion-datetime), el componente lo conserva; y una
// ventana que otro spec dejó abierta (ion-popover, ion-modal) atrapa el foco
export function loseFocus(): void {
  document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
  const field = document.createElement('input');
  document.body.append(field);
  field.focus();
  field.remove();
}
