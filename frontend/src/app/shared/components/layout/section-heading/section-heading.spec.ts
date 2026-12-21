import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { SectionHeading } from './section-heading';

describe('SectionHeading', () => {
  function render(
    data: Record<string, unknown>,
    inputs: { title?: string; subtitle?: string } = {},
  ): HTMLElement {
    TestBed.configureTestingModule({
      imports: [SectionHeading],
      providers: [
        provideAppTransloco(),
        { provide: ActivatedRoute, useValue: { snapshot: { data } } },
      ],
    });
    const fixture = TestBed.createComponent(SectionHeading);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the title and subtitle of its route, only on mobile', () => {
    const root = render({
      heading: {
        title: 'Tus viajes',
        subtitle: 'Tus viajes y solicitudes.',
        scrollsWithContent: true,
      },
    });

    expect(root.querySelector('h1')?.textContent).toBe('Tus viajes');
    expect(root.querySelector('p')?.textContent?.trim()).toBe('Tus viajes y solicitudes.');
    expect(root.classList).toContain('ion-hide-md-up');
  });

  it('shows nothing when the fixed strip already has the title (no repeated heading)', () => {
    const root = render({ heading: { title: 'Conversación', subtitle: 'Con quien conduce.' } });

    expect(root.querySelector('h1')).toBeNull();
  });

  // Inicio: el título cambia según haya viaje o no (ya traducido)
  it('shows the title and subtitle it is given instead of those of its route', () => {
    const root = render(
      { heading: { title: 'Tu próximo viaje', scrollsWithContent: true } },
      { title: 'Aún no tienes viajes', subtitle: 'Busca un viaje o publica el tuyo.' },
    );

    expect(root.querySelector('h1')?.textContent).toBe('Aún no tienes viajes');
    expect(root.querySelector('p')?.textContent).toBe('Busca un viaje o publica el tuyo.');
  });

  it('shows nothing without a heading', () => {
    expect(render({}).querySelector('h1')).toBeNull();
  });
});
