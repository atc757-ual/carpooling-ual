import { Component, computed, ElementRef, forwardRef, inject, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { IonIcon, ModalController } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { caretDownOutline } from 'ionicons/icons';
import { presentOverParent } from '../../../utils/modal-stack.util';
import { getPrefixCountry, SPANISH_PREFIX } from '../../../utils/phone-prefixes';
import { PhonePrefixModal } from '../../modals/phone-prefix-modal/phone-prefix-modal';

// Prefijo del teléfono dentro del campo del número (registro y «Mi teléfono»):
// la bandera y el código; al pulsarlo, la ventana «Código del país» con el
// buscador y la lista de países (PhonePrefixModal)
@Component({
  selector: 'app-phone-prefix-select',
  imports: [IonIcon, TranslocoPipe],
  templateUrl: './phone-prefix-select.html',
  styleUrl: './phone-prefix-select.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => PhonePrefixSelect),
      multi: true,
    },
  ],
})
export class PhonePrefixSelect implements ControlValueAccessor {
  private readonly modalController = inject(ModalController);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly value = signal(SPANISH_PREFIX);
  readonly isDisabled = signal(false);
  readonly country = computed(() => getPrefixCountry(this.value()));

  protected readonly caretIcon = caretDownOutline;

  private onChange: (prefix: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  async handleOpen(): Promise<void> {
    const modal = await this.modalController.create({
      component: PhonePrefixModal,
      cssClass: ['info-dialog', 'search-dialog'],
      componentProps: {
        selected: this.value(),
        // Desde otra ventana («Mi teléfono»): se abre encima, sin ✕ (guía de estilos)
        isNested: this.host.nativeElement.closest('ion-modal') !== null,
      },
    });
    await presentOverParent(modal, this.host.nativeElement);
    const { data, role } = await modal.onDidDismiss<string>();
    if (role === 'select' && data) this.handleChoose(data);
  }

  handleChoose(prefix: string): void {
    this.value.set(prefix);
    this.onChange(prefix);
    this.onTouched();
  }

  writeValue(prefix: string | null): void {
    this.value.set(prefix ?? SPANISH_PREFIX);
  }

  registerOnChange(onChange: (prefix: string) => void): void {
    this.onChange = onChange;
  }

  registerOnTouched(onTouched: () => void): void {
    this.onTouched = onTouched;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }
}
