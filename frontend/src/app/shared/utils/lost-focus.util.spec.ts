import { vi } from 'vitest';
import { focusIonButton, focusStatic, isFocusLost } from './lost-focus.util';

describe('lost focus', () => {
  beforeEach(() => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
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

  // El botón interno de un ion-button llega unos fotogramas tarde
  // Los fotogramas los pasa el test: con los de verdad, con toda la suite
  // en marcha, a veces no llegaban a tiempo
  function captureFrames(): FrameRequestCallback[] {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    return frames;
  }

  it('focuses the inner button of an ion-button once it is there', () => {
    const frames = captureFrames();
    const host = document.createElement('div');
    document.body.append(host);
    let isMounted = false;
    focusIonButton(() => (isMounted ? host : null));
    isMounted = true;
    host.attachShadow({ mode: 'open' }).append(document.createElement('button'));
    frames.shift()?.(0);

    expect(host.shadowRoot?.activeElement?.tagName).toBe('BUTTON');
    expect(frames).toHaveLength(0);
  });

  it('gives up when the button never appears', () => {
    const frames = captureFrames();
    const find = vi.fn().mockReturnValue(null);

    focusIonButton(find, 1);
    frames.shift()?.(0);

    expect(find).toHaveBeenCalledTimes(2);
    expect(frames).toHaveLength(0);
  });
});
