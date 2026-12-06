import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { provideTranslocoTestingSupport } from '../../../../core/i18n/testing-transloco';
import { PhonePrefixSelect } from './phone-prefix-select';

// Un formulario cualquiera que usa el campo, como el registro
@Component({
  imports: [ReactiveFormsModule, PhonePrefixSelect],
  template: `<app-phone-prefix-select [formControl]="prefix" />`,
})
class HostForm {
  readonly prefix = new FormControl('+34', { nonNullable: true });
}

describe('PhonePrefixSelect', () => {
  let fixture: ComponentFixture<HostForm>;
  let host: HostForm;
  let select: PhonePrefixSelect;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostForm],
      providers: [provideIonicAngular(), provideTranslocoTestingSupport()],
    });
    fixture = TestBed.createComponent(HostForm);
    host = fixture.componentInstance;
    fixture.detectChanges();
    select = fixture.debugElement.query(By.directive(PhonePrefixSelect))
      .componentInstance as PhonePrefixSelect;
  });

  // La ventana «Código del país», simulada: se cierra con lo indicado
  function mockModal(result: { data: string | null; role: string }): ReturnType<typeof vi.fn> {
    const modal = {
      present: vi.fn().mockResolvedValue(undefined),
      onDidDismiss: vi.fn().mockResolvedValue(result),
    };
    const create = vi.fn().mockResolvedValue(modal);
    vi.spyOn(TestBed.inject(ModalController), 'create').mockImplementation(create);
    return create;
  }

  function trigger(): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('.prefix-select__trigger')!;
  }

  it('shows the flag and the code of the form value', () => {
    expect(trigger().textContent).toContain('+34');
    expect(trigger().querySelector('.fi')?.classList).toContain('fi-es');
    expect(trigger().getAttribute('aria-label')).toBe('Prefijo del país: +34');
  });

  it('follows the value the form sets', () => {
    host.prefix.setValue('+44');
    fixture.detectChanges();

    expect(trigger().querySelector('.fi')?.classList).toContain('fi-gb');
  });

  it('passes the chosen prefix to the form, which becomes touched', () => {
    select.handleChoose('+39');

    expect(host.prefix.value).toBe('+39');
    expect(host.prefix.touched).toBe(true);
    expect(select.country()).toBe('it');
  });

  it('opens the country window and applies the country chosen there', async () => {
    const create = mockModal({ data: '+30', role: 'select' });

    await select.handleOpen();
    fixture.detectChanges();

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        cssClass: ['info-dialog', 'search-dialog'],
        componentProps: { selected: '+34', isNested: false },
      }),
    );
    expect(host.prefix.value).toBe('+30');
    expect(trigger().querySelector('.fi')?.classList).toContain('fi-gr');
  });

  it('keeps the code when the window is closed without choosing', async () => {
    mockModal({ data: null, role: 'cancel' });

    await select.handleOpen();

    expect(host.prefix.value).toBe('+34');
    expect(host.prefix.touched).toBe(false);
  });

  it('cannot be opened when the form disables it', () => {
    host.prefix.disable();
    fixture.detectChanges();

    expect(trigger().disabled).toBe(true);
  });
});
