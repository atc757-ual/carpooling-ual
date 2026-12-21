import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { translatePickerNames } from './datetime-names';

// Un ion-datetime de mentira, ya dibujado, con los nombres en inglés de Ionic
function fakeDatetime(): HTMLElement {
  const datetime = document.createElement('div');
  datetime.className = 'hydrated';
  datetime.attachShadow({ mode: 'open' }).innerHTML = `
    <button aria-label="Show year picker">diciembre de 2026</button>
    <button aria-label="Next month"></button>
    <div class="hour" aria-label="Select an hour"></div>
    <button class="day" aria-label="jueves, 24 de diciembre"></button>`;
  return datetime;
}

describe('translatePickerNames', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideAppTransloco()] });
    TestBed.inject(TranslocoService);
  });

  const names = (datetime: HTMLElement): (string | null)[] =>
    [...datetime.shadowRoot!.querySelectorAll('[aria-label]')].map((element) =>
      element.getAttribute('aria-label'),
    );

  it('translates the names of Ionic and leaves the days as they are', async () => {
    const datetime = fakeDatetime();

    await translatePickerNames(datetime);

    expect(names(datetime)).toEqual([
      'Elegir mes y año',
      'Mes siguiente',
      'Hora',
      'jueves, 24 de diciembre',
    ]);
  });

  it('translates them again when Ionic rewrites them', async () => {
    const datetime = fakeDatetime();
    await translatePickerNames(datetime);
    await translatePickerNames(datetime);

    datetime.shadowRoot!.querySelector('button')!.setAttribute('aria-label', 'Hide year picker');

    await vi.waitFor(() => expect(names(datetime)[0]).toBe('Volver a los días'));
  });

  it('reaches the names inside the month buttons', async () => {
    const datetime = fakeDatetime();
    const button = document.createElement('ion-button');
    datetime.shadowRoot!.append(button);
    const shadow = button.shadowRoot ?? button.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<button aria-label="Previous month"></button>';

    await translatePickerNames(datetime);

    expect(shadow.querySelector('button')?.getAttribute('aria-label')).toBe('Mes anterior');
  });

  it('does nothing without a picker or its interior', async () => {
    const empty = document.createElement('div');
    empty.className = 'hydrated';

    await expect(translatePickerNames(null)).resolves.toBeUndefined();
    await expect(translatePickerNames(empty)).resolves.toBeUndefined();
  });
});
