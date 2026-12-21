import { Component, computed, inject, Input, signal } from '@angular/core';
import { translate, TranslocoPipe } from '@jsverse/transloco';
import { IonButton, IonIcon, IonItem, IonList, ModalController } from '@ionic/angular';
import { checkmark, closeCircleOutline, mapOutline } from 'ionicons/icons';
import { CampusParking } from '../../../core/models/place.model';
import { ModalHeader } from '../../../shared/components/modals/modal-header/modal-header';
import { CAMPUS_NAME } from '../campus';
import { ParkingsMap } from '../parkings-map/parkings-map';

// Los parkings del campus en una sola ventana con dos vistas:
// - la lista (en el móvil, al tocar el campo): los parkings y, debajo, ver el
//   mapa del campus y, con uno elegido, quitarlo (role 'clear');
// - el mapa del campus, en la misma ventana («Volver a la lista» debajo, y ✕
//   también vuelve). En
//   escritorio se abre ya en el mapa (startOnMap), desde el desplegable.
// Elegir uno, en la lista o tocándolo en el mapa, la cierra con su id
// (role 'select')
@Component({
  selector: 'app-parking-sheet',
  imports: [IonButton, IonIcon, IonItem, IonList, ModalHeader, ParkingsMap, TranslocoPipe],
  templateUrl: './parking-sheet.html',
  styleUrl: './parking-sheet.scss',
})
export class ParkingSheet {
  private readonly modalController = inject(ModalController);

  @Input() title = '';
  @Input() parkings: readonly CampusParking[] = [];
  @Input() selectedId = '';
  // Escritorio: solo el mapa, sin la lista (ya está en el desplegable)
  @Input() set startOnMap(isOnMap: boolean) {
    this.isOnMap.set(isOnMap);
    this.canGoBack.set(!isOnMap);
  }

  readonly isOnMap = signal(false);
  // Con la lista detrás (móvil): «Volver a la lista» bajo el mapa, y ✕
  // también vuelve a ella en vez de cerrar
  readonly canGoBack = signal(true);
  readonly headerTitle = computed(() =>
    this.isOnMap() ? translate('search.campusParkings') : this.title,
  );

  protected readonly checkIcon = checkmark;
  protected readonly mapIcon = mapOutline;
  protected readonly clearIcon = closeCircleOutline;

  protected parkingName(parking: CampusParking): string {
    return `${CAMPUS_NAME} · ${parking.name}`;
  }

  handleSelect(id: string): Promise<boolean> {
    return this.modalController.dismiss(id, 'select');
  }

  handleShowMap(): void {
    this.isOnMap.set(true);
  }

  handleBack(): void {
    this.isOnMap.set(false);
  }

  // El campo vuelve a quedar vacío (role 'clear')
  handleClear(): Promise<boolean> {
    return this.modalController.dismiss(null, 'clear');
  }

  async handleClose(): Promise<void> {
    if (this.isOnMap() && this.canGoBack()) {
      this.handleBack();
      return;
    }
    await this.modalController.dismiss(null, 'cancel');
  }
}
