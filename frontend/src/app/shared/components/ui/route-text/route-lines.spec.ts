import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { TestBed } from '@angular/core/testing';
import { RouteLines } from './route-lines';

describe('RouteLines', () => {
  function render(inputs: Record<string, string | null>): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideAppTransloco()] });
    const fixture = TestBed.createComponent(RouteLines);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const normalized = (el: Element | null): string =>
    el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('shows where it goes and, below, where it leaves from', () => {
    const root = render({ from: 'Roquetas de Mar', to: 'Campus UAL' });

    expect(normalized(root.querySelector('.route-lines__to'))).toBe('Hacia Campus UAL');
    expect(normalized(root.querySelector('.route-lines__from'))).toBe('Desde Roquetas de Mar');
  });

  it('adds the detail after the origin, on the same line', () => {
    const root = render({ from: 'Roquetas de Mar', to: 'Campus UAL', detail: 'Conduce Lucía' });

    expect(normalized(root.querySelector('.route-lines__from'))).toBe(
      'Desde Roquetas de Mar · Conduce Lucía',
    );
  });
});
