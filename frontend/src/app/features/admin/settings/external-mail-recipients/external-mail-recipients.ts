import { Component, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonButton, IonIcon, IonInput, IonItem, IonLabel, IonList } from '@ionic/angular';
import { trashOutline } from 'ionicons/icons';
import { CONFIRM_ICONS, ConfirmService } from '../../../../core/services/ui/confirm.service';

// Cuántas admite la API (MAX_EXTERNAL_MAIL_RECIPIENTS del backend)
export const MAX_RECIPIENTS = 20;

// Por qué no se puede añadir una dirección; null si se puede
export function recipientError(address: string, recipients: string[]): string | null {
  if (recipients.includes(address)) {
    return 'Ya está en la lista.';
  }
  if (recipients.length >= MAX_RECIPIENTS) {
    return `Como mucho, ${MAX_RECIPIENTS} direcciones.`;
  }
  return null;
}

// Las direcciones que reciben por el servidor SMTP real, una por fila con su
// botón de quitar (como las filas de Catálogos), y el campo para añadir otra.
// No guarda nada: avisa de la lista nueva y la guarda la pantalla. Quitar una
// dirección pide confirmarlo antes
@Component({
  selector: 'app-external-mail-recipients',
  imports: [IonButton, IonIcon, IonInput, IonItem, IonLabel, IonList, ReactiveFormsModule],
  templateUrl: './external-mail-recipients.html',
  styleUrl: './external-mail-recipients.scss',
})
export class ExternalMailRecipients {
  readonly recipients = input.required<string[]>();
  readonly isDisabled = input(false);
  readonly recipientsChange = output<string[]>();

  private readonly confirm = inject(ConfirmService);

  protected readonly removeIcon = trashOutline;
  // Sin validadores en el control: se comprueba solo al añadir (así el campo
  // no se pone rojo al salir de él vacío)
  readonly address = new FormControl('', { nonNullable: true });
  readonly errorText = signal<string | null>(null);

  handleAdd(): void {
    const address = this.address.value.trim().toLowerCase();
    if (!address || Validators.email(new FormControl(address)) !== null) {
      this.errorText.set('Escribe un correo válido, como nombre@gmail.com.');
      return;
    }
    const error = recipientError(address, this.recipients());
    this.errorText.set(error);
    if (error === null) {
      this.recipientsChange.emit([...this.recipients(), address]);
      this.address.reset();
    }
  }

  async handleRemove(address: string): Promise<void> {
    const isConfirmed = await this.confirm.ask({
      header: '¿Quitar esta dirección?',
      message: `${address} dejará de recibir los correos por el servidor SMTP real. Los suyos irán a Mailpit.`,
      confirmText: 'Quitar',
      icon: CONFIRM_ICONS.remove,
    });
    if (!isConfirmed) {
      return;
    }
    this.errorText.set(null);
    this.recipientsChange.emit(this.recipients().filter((recipient) => recipient !== address));
  }
}
