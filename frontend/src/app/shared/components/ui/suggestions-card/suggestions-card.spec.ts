import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { helpCircleOutline, searchOutline } from 'ionicons/icons';
import { Suggestion, SuggestionsCard } from './suggestions-card';

describe('SuggestionsCard', () => {
  function render(items: readonly Suggestion[]): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideIonicAngular(), provideRouter([])] });
    const fixture = TestBed.createComponent(SuggestionsCard);
    fixture.componentRef.setInput('heading', 'Te puede interesar');
    fixture.componentRef.setInput('items', items);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists each suggestion with its title and detail, named by the card title', () => {
    const root = render([
      { link: '/tabs/search', title: 'Buscar viaje', detail: 'Al campus', icon: searchOutline },
      {
        link: '/tabs/profile/help',
        title: '¿Tienes dudas?',
        detail: 'FAQ',
        icon: helpCircleOutline,
      },
    ]);

    const title = root.querySelector('ion-card-title');
    expect(title?.textContent).toBe('Te puede interesar');
    expect(root.querySelector('nav')?.getAttribute('aria-labelledby')).toBe(title?.id);
    const rows = [...root.querySelectorAll('.suggestions-card__item')];
    expect(rows.map((row) => row.textContent?.trim())).toEqual([
      'Buscar viajeAl campus',
      '¿Tienes dudas?FAQ',
    ]);
    // La última, sin línea debajo
    expect((rows.at(-1) as HTMLIonItemElement).lines).toBe('none');
    expect((rows[0] as HTMLIonItemElement).lines).toBe('full');
  });

  it('shows nothing without suggestions', () => {
    expect(render([]).querySelector('ion-card')).toBeNull();
  });
});
