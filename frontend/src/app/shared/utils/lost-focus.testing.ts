// Deja el foco perdido (en el body), como cuando desaparece el control que lo
// tenía. blur() no basta: si otro spec dejó el foco dentro del shadow DOM de un
// componente de Ionic (p. ej. ion-datetime), el componente lo conserva
export function loseFocus(): void {
  const field = document.createElement('input');
  document.body.append(field);
  field.focus();
  field.remove();
}
