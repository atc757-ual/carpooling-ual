import { translate } from '@jsverse/transloco';

// Lleva el foco dentro del selector de Ionic al abrirse su desplegable o su
// hoja (WCAG 2.1.1): la trampa de foco de ion-popover e ion-modal solo ve los
// controles fuera del shadow DOM, y con Tab no se llegaba a los días ni a las
// ruedas. En la fecha, al cuerpo del calendario, y Ionic lo pasa al día
// elegido (se mueve con las flechas y se elige con Intro); en la hora, a la
// rueda de las horas (lo que recibe el foco dentro de ion-picker-column; su
// setFocus no lo mueve). Ionic no da un método para esto: si cambia su
// interior, el foco se queda donde estaba y todo lo demás sigue igual. Se
// espera una vuelta: justo después de avisar de que se ha abierto, Ionic pone
// el foco en el propio desplegable o en la hoja
export async function focusPickerInterior(datetime: HTMLElement | null): Promise<void> {
  const root = datetime?.shadowRoot;
  if (!root) {
    return;
  }
  // Primero el calendario: la fecha también lleva ruedas (las del mes y el año,
  // ocultas hasta pulsar «diciembre de 2026»)
  const calendar = root.querySelector<HTMLElement>('.calendar-body');
  // Los días son botones sueltos (Ionic no les da papel de calendario): sin
  // esto, NVDA sigue en modo exploración y las flechas mueven su cursor de
  // lectura en vez de cambiar de día. Como aplicación, pasa a modo foco y lee
  // cada día al llegar («sábado, 5 de diciembre»)
  calendar?.setAttribute('role', 'application');
  calendar?.setAttribute('aria-label', translate('common.datetime.calendar'));
  await new Promise((resolve) => setTimeout(resolve));
  const wheel = root
    .querySelector('ion-picker-column')
    ?.shadowRoot?.querySelector<HTMLElement>('[tabindex]');
  (calendar ?? wheel)?.focus();
}
