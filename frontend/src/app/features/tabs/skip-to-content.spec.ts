import { focusPageContent } from './skip-to-content';

describe('focusPageContent', () => {
  let host: HTMLElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });

  afterEach(() => host.remove());

  function chrome(): HTMLElement {
    return host.querySelector<HTMLElement>('.tabs-chrome')!;
  }

  it('moves the focus to the title of the screen', () => {
    host.innerHTML =
      '<div class="tabs-chrome"><div class="greeting-bar"><h1>Buscar viaje</h1></div></div><p>Texto</p>';

    focusPageContent(chrome());

    expect(document.activeElement?.textContent).toBe('Buscar viaje');
    // No se añade al recorrido con el Tab
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  });

  it('moves the focus to what comes after the strip when it has no title', () => {
    host.innerHTML = '<div class="tabs-chrome"></div><section>Contenido</section>';

    focusPageContent(chrome());

    expect(document.activeElement?.textContent).toBe('Contenido');
  });

  it('leaves the focus where it was when the screen has no content yet', () => {
    host.innerHTML = '<button>Menú</button><div class="tabs-chrome"></div>';
    host.querySelector('button')!.focus();

    focusPageContent(chrome());

    expect(document.activeElement?.textContent).toBe('Menú');
  });
});
