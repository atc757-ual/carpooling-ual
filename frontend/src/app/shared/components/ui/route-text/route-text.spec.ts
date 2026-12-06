import { TestBed } from '@angular/core/testing';
import { provideTranslocoTestingSupport } from '../../../../core/i18n/testing-transloco';
import { RouteText, routeLine } from './route-text';

describe('RouteText', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslocoTestingSupport()] });
  });

  it('shows the arrow only to the eye and says «a» to the screen reader', () => {
    const fixture = TestBed.createComponent(RouteText);
    fixture.componentRef.setInput('from', 'Roquetas de Mar');
    fixture.componentRef.setInput('to', 'Campus UAL');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('→');
    expect(root.querySelector('.visually-hidden')?.textContent?.trim()).toBe('a');
    expect(root.textContent).toContain('Roquetas de Mar');
    expect(root.textContent).toContain('Campus UAL');
  });

  it('puts the route in words inside a text, with the names there are', () => {
    expect(routeLine('Roquetas de Mar', 'Campus UAL')).toBe('Roquetas de Mar a Campus UAL');
    expect(routeLine(null, 'Campus UAL')).toBe('Campus UAL');
    expect(routeLine('Roquetas de Mar', null)).toBe('Roquetas de Mar');
    expect(routeLine(null, null)).toBe('');
  });
});
