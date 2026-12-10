import { TestBed } from '@angular/core/testing';
import { RouteBanner } from './route-banner';

describe('RouteBanner', () => {
  it('draws the route to the campus as a decorative picture', () => {
    const fixture = TestBed.createComponent(RouteBanner);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('svg .art__route')).not.toBeNull();
  });
});
