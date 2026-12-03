import { focusStatic, isFocusLost } from './lost-focus.util';

describe('lost focus', () => {
  beforeEach(() => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is lost when the focus is on the body', () => {
    (document.activeElement as HTMLElement | null)?.blur();

    expect(isFocusLost(document)).toBe(true);
  });

  it('is not lost while a control has it', () => {
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();

    expect(isFocusLost(document)).toBe(false);
  });

  it('focuses an element that is not a control, out of the Tab order', () => {
    const heading = document.createElement('h2');
    document.body.append(heading);

    focusStatic(heading);

    expect(document.activeElement).toBe(heading);
    expect(heading.getAttribute('tabindex')).toBe('-1');
  });

  it('keeps the tabindex it already had', () => {
    const notice = document.createElement('div');
    notice.setAttribute('tabindex', '0');
    document.body.append(notice);

    focusStatic(notice);

    expect(notice.getAttribute('tabindex')).toBe('0');
  });
});
