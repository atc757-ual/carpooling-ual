import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideTranslocoTestingSupport } from '../../../../core/i18n/testing-transloco';
import { focusPickerInterior } from './datetime-focus';

// Un ion-datetime de mentira: un elemento con su shadow DOM y lo que lleve dentro
function fakeDatetime(inner: string): HTMLElement {
  const datetime = document.createElement('div');
  document.body.append(datetime);
  datetime.attachShadow({ mode: 'open' }).innerHTML = inner;
  return datetime;
}

// Una rueda (ion-picker-column) con su parte que recibe el foco. Si otro test
// ya registró el de Ionic, trae su propio shadow DOM: se le añade la parte
function addWheel(datetime: HTMLElement): HTMLElement {
  const column = document.createElement('ion-picker-column');
  datetime.shadowRoot!.prepend(column);
  const shadow = column.shadowRoot ?? column.attachShadow({ mode: 'open' });
  shadow.prepend(Object.assign(document.createElement('div'), { tabIndex: 0 }));
  return column;
}

describe('focusPickerInterior', () => {
  beforeEach(() => {
    // El nombre del calendario se traduce
    TestBed.configureTestingModule({ providers: [provideTranslocoTestingSupport()] });
    TestBed.inject(TranslocoService);
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('puts the focus on the hour wheel', async () => {
    const datetime = fakeDatetime('');
    const column = addWheel(datetime);

    await focusPickerInterior(datetime);

    expect(datetime.shadowRoot!.activeElement).toBe(column);
  });

  it('puts the focus on the calendar, which hands it to the picked day', async () => {
    const datetime = fakeDatetime('<div class="calendar-body" tabindex="0"></div>');

    await focusPickerInterior(datetime);

    expect(datetime.shadowRoot!.activeElement?.className).toBe('calendar-body');
  });

  // Para que NVDA pase a modo foco y las flechas cambien de día
  it('turns the calendar into an application with its name', async () => {
    const datetime = fakeDatetime('<div class="calendar-body" tabindex="0"></div>');

    await focusPickerInterior(datetime);

    const calendar = datetime.shadowRoot!.querySelector('.calendar-body');
    expect(calendar?.getAttribute('role')).toBe('application');
    expect(calendar?.getAttribute('aria-label')).toBeTruthy();
  });

  // La fecha también lleva ruedas ocultas (mes y año): manda el calendario
  it('prefers the calendar to the hidden month and year wheels', async () => {
    const datetime = fakeDatetime('<div class="calendar-body" tabindex="0"></div>');
    addWheel(datetime);

    await focusPickerInterior(datetime);

    expect(datetime.shadowRoot!.activeElement?.className).toBe('calendar-body');
  });

  it('leaves the focus where it was without a picker or its parts', async () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();

    await focusPickerInterior(null);
    await focusPickerInterior(document.createElement('div'));
    await focusPickerInterior(fakeDatetime('<p>Nada</p>'));

    expect(document.activeElement).toBe(outside);
  });
});
