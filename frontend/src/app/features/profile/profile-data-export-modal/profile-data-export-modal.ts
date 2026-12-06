import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { IonButton, IonIcon, IonSpinner, ModalController } from '@ionic/angular';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { alertCircleOutline, checkmarkCircleOutline, downloadOutline } from 'ionicons/icons';
import { DataExport } from '../../../core/models/data-export.model';
import { FileSavePlugin } from '../../../core/plugins/file-save-plugin';
import { UsersService } from '../../../core/services/users/users.service';
import { ModalHeader } from '../../../shared/components/modals/modal-header/modal-header';
import { focusStatic } from '../../../shared/utils/lost-focus.util';
import { IdentityCheck } from '../identity-check/identity-check';

// Nombre del fichero, como el que propone la API: carpooling-ual-mis-datos-AAAA-MM-DD.json
export function dataExportFileName(generatedAt: string): string {
  return `carpooling-ual-mis-datos-${generatedAt.slice(0, 10)}.json`;
}

// Descargar mis datos (RGPD, arts. 15 y 20): qué incluye el fichero y, tras
// confirmar la identidad con el código del correo (IdentityCheck; al
// comprobarlo, la API lo gasta y devuelve los datos), «Tus datos están
// listos» y «Descargar» (en la app Android, «Guardar o compartir»). Los datos
// solo viven en memoria mientras la ventana está abierta. Se abre con
// ModalController; cierra con el rol 'cancel'
@Component({
  selector: 'app-profile-data-export-modal',
  imports: [ModalHeader, IonButton, IonIcon, IonSpinner, TranslocoPipe, IdentityCheck],
  templateUrl: './profile-data-export-modal.html',
  styleUrl: './profile-data-export-modal.scss',
})
export class ProfileDataExportModal {
  private readonly usersService = inject(UsersService);
  private readonly modalController = inject(ModalController);
  private readonly fileSave = inject(FileSavePlugin);
  private readonly transloco = inject(TranslocoService);
  private readonly injector = inject(Injector);
  private readonly readyNotice = viewChild<ElementRef<HTMLElement>>('readyNotice');

  readonly dataExport = signal<DataExport | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly isSaving = signal(false);
  // En la app Android el fichero se guarda o se comparte desde el menú del sistema
  protected readonly isNative = Capacitor.isNativePlatform();

  readonly requestCode = () => this.usersService.requestDataExport();
  // Comprobar el código ya trae los datos: el código es de un solo uso
  readonly verifyCode = async (code: string): Promise<void> => {
    this.dataExport.set(await this.usersService.confirmDataExport(code));
    this.focusReadyNotice();
  };
  // Lo que lleva el fichero (y lo que no), antes de pedir el código
  protected readonly contentKeys = [
    'profile.dataExportModal.includesAccount',
    'profile.dataExportModal.includesTrips',
    'profile.dataExportModal.includesMessages',
    'profile.dataExportModal.includesReviews',
    'profile.dataExportModal.excludesOthers',
  ];

  protected readonly readyIcon = checkmarkCircleOutline;
  protected readonly downloadIcon = downloadOutline;
  protected readonly alertIcon = alertCircleOutline;

  // Las casillas del código desaparecen y el foco se perdería (WCAG 2.4.3): va
  // al aviso «Tus datos están listos», y el lector lo lee entero
  private focusReadyNotice(): void {
    afterNextRender(
      () => {
        const notice = this.readyNotice()?.nativeElement;
        if (notice) {
          focusStatic(notice);
        }
      },
      { injector: this.injector },
    );
  }

  fileName(): string {
    const data = this.dataExport();
    return data === null ? '' : dataExportFileName(data.generatedAt);
  }

  async handleSave(): Promise<void> {
    const data = this.dataExport();
    if (data === null || this.isSaving()) {
      return;
    }
    this.errorMessage.set(null);
    this.isSaving.set(true);
    try {
      await this.fileSave.save({
        fileName: dataExportFileName(data.generatedAt),
        content: JSON.stringify(data, null, 2),
        mimeType: 'application/json',
        shareTitle: this.transloco.translate('profile.dataExportModal.title'),
      });
    } catch (error) {
      this.errorMessage.set(this.transloco.translate('profile.dataExportModal.saveError'));
      throw error;
    } finally {
      this.isSaving.set(false);
    }
  }

  close(): void {
    void this.modalController.dismiss(null, 'cancel');
  }
}
