import { TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { LiveTripIntroModal } from './live-trip-intro-modal';

describe('LiveTripIntroModal', () => {
  it('explains the button and closes with what the user chooses', () => {
    const dismiss = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [LiveTripIntroModal],
      providers: [
        provideIonicAngular(),
        provideAppTransloco(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    const fixture = TestBed.createComponent(LiveTripIntroModal);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.textContent).toContain('Tu viaje, en directo');
    const [search, publish] = root.querySelectorAll('.live-intro__actions form');
    search.dispatchEvent(new Event('submit'));
    expect(dismiss).toHaveBeenLastCalledWith(null, 'search');
    publish.dispatchEvent(new Event('submit'));
    expect(dismiss).toHaveBeenLastCalledWith(null, 'publish');

    fixture.debugElement
      .query(({ name }) => name === 'app-modal-header')
      .triggerEventHandler('closed');
    expect(dismiss).toHaveBeenLastCalledWith(null, 'cancel');
  });
});
