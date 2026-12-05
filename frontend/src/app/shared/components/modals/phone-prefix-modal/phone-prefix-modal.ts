import { Component, computed, inject, Input, signal, viewChild } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  IonItem,
  IonItemDivider,
  IonItemGroup,
  IonLabel,
  IonList,
  IonSearchbar,
  ModalController,
} from '@ionic/angular';
import { appLocale } from '../../../../core/i18n/app-locale';
import { SearchbarLabels } from '../../../directives/searchbar-labels.directive';
import { groupByInitial, searchPhoneCountries } from '../../../utils/phone-country-search.util';
import { ModalHeader } from '../modal-header/modal-header';

// Ventana «Código del país» del campo del teléfono: el buscador arriba y los
// países por orden alfabético, agrupados por su inicial, con su bandera y su
// prefijo. Al elegir uno se cierra y lo devuelve (rol «select»)
@Component({
  selector: 'app-phone-prefix-modal',
  imports: [
    IonItem,
    IonItemDivider,
    IonItemGroup,
    IonLabel,
    IonList,
    IonSearchbar,
    ModalHeader,
    SearchbarLabels,
    TranslocoPipe,
  ],
  templateUrl: './phone-prefix-modal.html',
  styleUrl: './phone-prefix-modal.scss',
})
export class PhonePrefixModal {
  private readonly modalController = inject(ModalController);

  // El prefijo que tiene el campo, para marcarlo en la lista
  @Input() selected = '';
  // Abierta desde otra ventana («Mi teléfono»): sin ✕, se vuelve con la flecha
  @Input() isNested = false;

  readonly text = signal('');
  readonly groups = computed(() => groupByInitial(searchPhoneCountries(this.text(), appLocale())));
  readonly resultCount = computed(() =>
    this.groups().reduce((total, group) => total + group.countries.length, 0),
  );
  readonly countLabelKey = computed(() =>
    this.resultCount() === 1 ? 'common.countryPrefixCount.one' : 'common.countryPrefixCount.other',
  );

  private readonly searchbar = viewChild(IonSearchbar);

  ionViewDidEnter(): void {
    void this.searchbar()?.setFocus();
  }

  handleInput(text: string): void {
    this.text.set(text);
  }

  handleChoose(prefix: string): void {
    void this.modalController.dismiss(prefix, 'select');
  }

  handleClose(): void {
    void this.modalController.dismiss(null, 'cancel');
  }
}
