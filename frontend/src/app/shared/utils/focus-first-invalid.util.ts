import { AbstractControl } from '@angular/forms';

// Los campos de Ionic que se pueden enfocar y que marcan su error con la
// clase ion-invalid (Angular la pone con el control tocado y no válido)
const INVALID_FIELD_SELECTOR = [
  'ion-input.ion-invalid.ion-touched',
  'ion-textarea.ion-invalid.ion-touched',
  'ion-select.ion-invalid.ion-touched',
  'ion-checkbox.ion-invalid.ion-touched',
].join(', ');

interface FocusableField extends HTMLElement {
  setFocus?: () => Promise<void>;
}

export interface SubmitGuard {
  form: AbstractControl;
  isSubmitting: () => boolean;
  // Donde buscar los campos (el elemento de la pantalla)
  root: HTMLElement;
}

// Al principio de cada envío de un formulario de acceso: si ya se está
// enviando (segundo clic), o falta algo (marca los errores y lleva el foco al
// primero), avisa de que no se envía. El botón nunca se desactiva: con Tab no
// se encontraría y el lector diría «no disponible»
export function shouldSkipSubmit({ form, isSubmitting, root }: SubmitGuard): boolean {
  if (isSubmitting()) {
    return true;
  }
  if (form.invalid) {
    form.markAllAsTouched();
    void focusFirstInvalidField(root);
    return true;
  }
  return false;
}

// Al enviar un formulario incompleto, el foco va al primer campo con error:
// quien usa el teclado o un lector de pantalla llega directo a lo que falta, y
// el lector lee su etiqueta y su error. Se llama tras markAllAsTouched(): las
// clases de error se pintan en el siguiente ciclo, por eso espera un momento.
// Devuelve si ha encontrado alguno
export async function focusFirstInvalidField(root: HTMLElement): Promise<boolean> {
  await new Promise((resolve) => setTimeout(resolve));
  const field = root.querySelector<FocusableField>(INVALID_FIELD_SELECTOR);
  if (field === null) {
    return false;
  }
  if (field.setFocus) {
    await field.setFocus();
  } else {
    field.focus();
  }
  return true;
}
