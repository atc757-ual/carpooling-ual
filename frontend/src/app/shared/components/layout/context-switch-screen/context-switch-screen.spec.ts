import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestingTransloco } from '../../../../core/i18n/testing-transloco';
import { AppContext } from '../../../../core/services/ui/app-context.service';
import { ContextSwitchService } from '../../../../core/services/ui/context-switch.service';
import { ContextSwitchScreen } from './context-switch-screen';

describe('ContextSwitchScreen', () => {
  const target = signal<AppContext | null>(null);
  let fixture: ComponentFixture<ContextSwitchScreen>;

  function output(): HTMLOutputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('output')!;
  }

  beforeEach(() => {
    target.set(null);
    TestBed.configureTestingModule({
      imports: [ContextSwitchScreen],
      providers: [
        provideTestingTransloco(),
        { provide: ContextSwitchService, useValue: { target } },
      ],
    });
    fixture = TestBed.createComponent(ContextSwitchScreen);
    fixture.detectChanges();
  });

  it('is an empty live region until the part of the app changes', () => {
    expect(output().children).toHaveLength(0);
    expect(output().textContent?.trim()).toBe('');
  });

  it('says where it goes, with the colour of the panel', () => {
    target.set('admin');
    fixture.detectChanges();

    expect(output().textContent?.trim()).toBe('Abriendo el panel…');
    expect(output().querySelector('.context-switch--admin')).not.toBeNull();
    expect(output().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('says it goes back to the app, with the colour of the app', () => {
    target.set('app');
    fixture.detectChanges();

    expect(output().textContent?.trim()).toBe('Volviendo a la app…');
    expect(output().querySelector('.context-switch--admin')).toBeNull();
  });
});
