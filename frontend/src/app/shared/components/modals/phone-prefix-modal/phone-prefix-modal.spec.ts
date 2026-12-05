import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { setAppLocale } from '../../../../core/i18n/app-locale';
import { PhonePrefixModal } from './phone-prefix-modal';

describe('PhonePrefixModal', () => {
  let fixture: ComponentFixture<PhonePrefixModal>;
  let modal: PhonePrefixModal;
  let dismiss: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    dismiss = vi.fn().mockResolvedValue(true);
    setAppLocale('es');
    TestBed.configureTestingModule({
      imports: [PhonePrefixModal],
      providers: [
        provideIonicAngular(),
        provideAppTransloco(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    fixture = TestBed.createComponent(PhonePrefixModal);
    modal = fixture.componentInstance;
    modal.selected = '+34';
    fixture.detectChanges();
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the countries grouped by initial, with their name and code', () => {
    const initials = [...element().querySelectorAll('.prefix-modal__initial')].map((divider) =>
      divider.textContent?.trim(),
    );
    expect(initials[0]).toBe('A');

    const spain = [...element().querySelectorAll('ion-item')].find((item) =>
      item.textContent?.includes('España'),
    );
    expect(spain?.textContent).toContain('+34');
    expect(spain?.querySelector('.fi')?.classList).toContain('fi-es');
  });

  it('marks the code that the field already has', () => {
    const selected = element().querySelector('ion-item.select-option--selected');

    expect(selected?.textContent).toContain('España');
    expect(selected?.getAttribute('aria-current')).toBe('true');
  });

  it('filters the list as the user types and says how many are left', () => {
    modal.handleInput('grec');
    fixture.detectChanges();

    const items = element().querySelectorAll('ion-item');
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain('Grecia');
    expect(element().querySelector('output')?.textContent).toContain('1 país');
    expect(element().querySelector('output')?.textContent).not.toContain('países');
  });

  it('says so when no country matches', () => {
    modal.handleInput('xyz');
    fixture.detectChanges();

    expect(element().querySelector('ion-item')).toBeNull();
    expect(element().querySelector('.prefix-modal__empty')?.textContent).toContain(
      'Ningún país coincide con «xyz»',
    );
  });

  it('returns the chosen code when a country is picked', () => {
    modal.handleChoose('+30');

    expect(dismiss).toHaveBeenCalledWith('+30', 'select');
  });

  it('closes without a code', () => {
    modal.handleClose();

    expect(dismiss).toHaveBeenCalledWith(null, 'cancel');
  });

  it('has the close button on its own and the back arrow inside another window', () => {
    expect(element().querySelector('.modal-close-button')).not.toBeNull();
    expect(element().querySelector('.modal-back-button')).toBeNull();

    fixture = TestBed.createComponent(PhonePrefixModal);
    fixture.componentInstance.isNested = true;
    fixture.detectChanges();

    expect(element().querySelector('.modal-close-button')).toBeNull();
    expect(element().querySelector('.modal-back-button')).not.toBeNull();
  });
});
