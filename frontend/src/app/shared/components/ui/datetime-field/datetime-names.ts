import { translate } from '@jsverse/transloco';
import { whenIonicReady } from '../../../utils/ionic-ready.util';

// Los nombres que Ionic pone en inglés dentro de ion-datetime, sin opción para
// cambiarlos, y su texto en la app (WCAG 3.1.2 y 4.1.2)
const IONIC_NAMES: Readonly<Record<string, string>> = {
  'Show year picker': 'common.datetime.pickMonth',
  'Hide year picker': 'common.datetime.backToDays',
  'Previous month': 'common.datetime.previousMonth',
  'Next month': 'common.datetime.nextMonth',
  'Select an hour': 'common.datetime.hour',
  'Select a minute': 'common.datetime.minute',
  'Select a month': 'common.datetime.month',
  'Select a year': 'common.datetime.year',
};

const watched = new WeakSet<ShadowRoot>();

// Traduce los nombres del calendario y de las ruedas. Ionic los vuelve a
// escribir en inglés al cambiar de vista (días o mes y año), así que se vigilan
export async function translatePickerNames(datetime: HTMLElement | null): Promise<void> {
  if (!datetime) {
    return;
  }
  await whenIonicReady(datetime);
  const root = datetime.shadowRoot;
  if (!root) {
    return;
  }
  translateNames(root);
  if (!watched.has(root)) {
    watched.add(root);
    new MutationObserver(() => translateNames(root)).observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-label'],
    });
  }
}

function translateNames(root: ShadowRoot): void {
  // Los botones del mes anterior y el siguiente guardan el nombre en su propio
  // shadow DOM (ion-button se lo pasa a su botón interno)
  const inner = [...root.querySelectorAll('ion-button')].flatMap((button) => [
    ...(button.shadowRoot?.querySelectorAll('[aria-label]') ?? []),
  ]);
  for (const element of [...root.querySelectorAll('[aria-label]'), ...inner]) {
    const key = IONIC_NAMES[element.getAttribute('aria-label') ?? ''];
    if (key) {
      element.setAttribute('aria-label', translate(key));
    }
  }
}
