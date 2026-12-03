import { TestBed } from '@angular/core/testing';
import { DialogNameService, findDialogTitle } from './dialog-name.service';

// Un div hace de ion-modal, con su diálogo en el shadow DOM como el de Ionic
function modalStub(title: string | null, dialogName?: string): HTMLElement {
  const modal = document.createElement('div');
  modal.className = 'modal-stub';
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  if (dialogName) {
    dialog.setAttribute('aria-label', dialogName);
  }
  modal.attachShadow({ mode: 'open' }).append(dialog);
  if (title !== null) {
    const heading = document.createElement('h2');
    heading.textContent = title;
    modal.append(heading);
  }
  document.body.append(modal);
  return modal;
}

function dialogNameOf(modal: HTMLElement): string | null | undefined {
  return modal.shadowRoot?.querySelector('[role="dialog"]')?.getAttribute('aria-label');
}

function present(modal: HTMLElement): void {
  modal.dispatchEvent(new CustomEvent('ionModalDidPresent', { bubbles: true }));
}

describe('DialogNameService', () => {
  beforeEach(() => TestBed.inject(DialogNameService).start());

  afterEach(() => {
    document.querySelectorAll('.modal-stub').forEach((modal) => modal.remove());
  });

  it('finds the first heading of the window, with its spaces tidied', () => {
    expect(findDialogTitle(modalStub('  Permisos de\n   este dispositivo '))).toBe(
      'Permisos de este dispositivo',
    );
    expect(findDialogTitle(modalStub(null))).toBeNull();
    expect(findDialogTitle(modalStub('   '))).toBeNull();
  });

  it('names an unnamed window after its first heading when it opens', () => {
    const modal = modalStub('¿Te avisamos de las solicitudes?');

    present(modal);

    expect(dialogNameOf(modal)).toBe('¿Te avisamos de las solicitudes?');
  });

  it('keeps the name a window already has', () => {
    const modal = modalStub('Otro título', 'Descargar mis datos');

    present(modal);

    expect(dialogNameOf(modal)).toBe('Descargar mis datos');
  });

  it('leaves a window without a heading unnamed', () => {
    const modal = modalStub(null);

    present(modal);

    expect(dialogNameOf(modal)).toBeNull();
  });
});
