import { TranslocoPipe } from '@jsverse/transloco';
import { Component, computed, inject, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { IonCheckbox, ModalController } from '@ionic/angular';
import { DeclarationDocument, openDeclarationModal } from '../declaration-modal/declaration-modal';

// Una declaración del conductor (RF-21) con su casilla: la suya en Publicar y
// la de cada vehículo al registrarlo. El enlace abre la declaración completa
// en una ventana; «Acepto la declaración» marca la casilla
@Component({
  selector: 'app-declaration-field',
  imports: [ReactiveFormsModule, IonCheckbox, TranslocoPipe],
  templateUrl: './declaration-field.html',
  styleUrl: './declaration-field.scss',
})
export class DeclarationField {
  private readonly modalController = inject(ModalController);

  readonly control = input.required<FormControl<boolean>>();
  readonly document = input<DeclarationDocument>('driver_declaration');
  readonly isInline = input(false);
  readonly readRequested = output();
  // El nombre de la casilla: la frase entera que se ve a su lado
  protected readonly labelKey = computed(() =>
    this.document() === 'vehicle_declaration'
      ? 'publish.vehicleDeclarationCheckbox'
      : 'publish.driverDeclarationCheckbox',
  );

  async handleRead(): Promise<void> {
    if (this.isInline()) {
      this.readRequested.emit();
      return;
    }
    if (await openDeclarationModal(this.modalController, this.document())) {
      this.control().setValue(true);
    }
  }
}
