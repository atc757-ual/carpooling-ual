import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SearchbarLabels } from './searchbar-labels.directive';

// Un ion-searchbar de mentira, ya dibujado, con su campo y su botón de borrar
// como los pone Ionic (en inglés)
@Component({
  imports: [SearchbarLabels],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <ion-searchbar class="hydrated" [appSearchbarLabels]="label()" clearLabel="Borrar la búsqueda">
      <input aria-label="search text" />
      <button class="searchbar-clear-button" aria-label="reset"></button>
    </ion-searchbar>
  `,
})
class Host {
  readonly label = signal('Busca tu duda');
}

describe('SearchbarLabels', () => {
  it('names the field and the clear button in the language of the app', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    await vi.waitFor(() =>
      expect(root.querySelector('input')?.getAttribute('aria-label')).toBe('Busca tu duda'),
    );
    expect(root.querySelector('.searchbar-clear-button')?.getAttribute('aria-label')).toBe(
      'Borrar la búsqueda',
    );
  });

  it('follows the label when it changes (another language)', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    fixture.componentInstance.label.set('Search your question');
    fixture.detectChanges();

    await vi.waitFor(() =>
      expect(root.querySelector('input')?.getAttribute('aria-label')).toBe('Search your question'),
    );
  });
});
