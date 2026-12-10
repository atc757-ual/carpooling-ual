import { TestBed } from '@angular/core/testing';
import { Illustration, IllustrationKind } from './illustration';

describe('Illustration', () => {
  function render(kind: IllustrationKind): HTMLElement {
    const fixture = TestBed.createComponent(Illustration);
    fixture.componentRef.setInput('kind', kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  // Cada dibujo es distinto y decorativo: el lector de pantalla no lo lee
  it.each<IllustrationKind>([
    'push',
    'location',
    'trip-end',
    'search-start',
    'add-vehicle',
    'offline',
  ])('draws %s as a decorative picture', (kind) => {
    const root = render(kind);

    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('svg')?.getAttribute('focusable')).toBe('false');
    expect(root.querySelectorAll('svg *').length).toBeGreaterThan(5);
  });

  it('draws something different for each kind', () => {
    const drawings = new Set(
      (['push', 'location', 'trip-end', 'search-start', 'add-vehicle', 'offline'] as const).map(
        (kind) => render(kind).querySelector('svg')?.innerHTML,
      ),
    );

    expect(drawings.size).toBe(6);
  });
});
