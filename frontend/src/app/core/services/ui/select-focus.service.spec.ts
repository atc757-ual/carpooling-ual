import { TestBed } from '@angular/core/testing';
import { findSelectOption, SelectFocusService } from './select-focus.service';

// Un desplegable de ion-select con dos opciones (la segunda, elegida si se pide)
function selectPopover(isSecondChecked: boolean): HTMLElement {
  // Un div hace de ion-popover: el de verdad no pinta su contenido sin presentarse
  const popover = document.createElement('div');
  popover.className = 'select-popover-stub';
  const list = document.createElement('ion-select-popover');
  for (const isChecked of [false, isSecondChecked]) {
    const option = document.createElement('ion-radio');
    option.tabIndex = 0;
    option.classList.toggle('radio-checked', isChecked);
    list.append(option);
  }
  popover.append(list);
  return popover;
}

describe('SelectFocusService', () => {
  afterEach(() => {
    document.querySelectorAll('.select-popover-stub').forEach((popover) => popover.remove());
  });

  it('finds the chosen option, or the first one, only in an ion-select popover', () => {
    const chosen = selectPopover(true);
    const unchosen = selectPopover(false);

    expect(findSelectOption(chosen)).toBe(chosen.querySelectorAll('ion-radio')[1]);
    expect(findSelectOption(unchosen)).toBe(unchosen.querySelector('ion-radio'));
    expect(findSelectOption(document.createElement('ion-popover'))).toBeNull();
  });

  it('moves the focus to the chosen option when the popover opens', async () => {
    TestBed.inject(SelectFocusService).start();
    const popover = selectPopover(true);
    document.body.append(popover);

    popover.dispatchEvent(new CustomEvent('ionPopoverDidPresent', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve));

    expect(document.activeElement).toBe(popover.querySelectorAll('ion-radio')[1]);
  });
});
