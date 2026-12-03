import { Component, computed, inject, linkedSignal, resource, signal } from '@angular/core';
import {
  IonButton,
  IonCard,
  IonSelect,
  IonSelectOption,
  IonSkeletonText,
  IonToggle,
} from '@ionic/angular';
import { dateTimeFormat } from '../../../core/i18n/app-locale';
import {
  AdminPlatformSettings,
  PlatformSettingsChange,
} from '../../../core/models/admin-settings.model';
import { ApiError } from '../../../core/models/api-error.model';
import { AdminSettingsService } from '../../../core/services/admin/admin-settings.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { AdminSectionTabs } from '../../../shared/components/layout/admin-section-tabs/admin-section-tabs';
import { HeadingContent } from '../../../shared/directives/heading-content.directive';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { CONFIGURATION_TABS } from '../admin-sections';

const CHANGED_AT = () =>
  dateTimeFormat({
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

// «Último cambio: 24 nov 2026, 10:30 · Ana García»
export function lastChangeText(settings: AdminPlatformSettings): string {
  if (settings.updatedAt === null) {
    return 'Sin cambios desde la instalación.';
  }
  const when = CHANGED_AT().format(new Date(settings.updatedAt));
  const who = settings.updatedBy?.name ?? 'una cuenta eliminada';
  return `Último cambio: ${when} · ${who}.`;
}

// El umbral del retraso: el de la instalación y las cifras que se ofrecen
// (la API admite de 1 a 30 min)
export const DEFAULT_DELAY_THRESHOLD_MIN = 5;
const DELAY_THRESHOLD_CHOICES = [3, 5, 7, 10, 15, 20];

export function delayThresholdOptions(saved: number | undefined): number[] {
  return saved === undefined || DELAY_THRESHOLD_CHOICES.includes(saved)
    ? DELAY_THRESHOLD_CHOICES
    : [...DELAY_THRESHOLD_CHOICES, saved].sort((a, b) => a - b);
}

// Ajustes de la plataforma: lo que el administrador enciende o apaga para
// todos. Cada cambio se guarda al momento; si falla, vuelve a como estaba
@Component({
  selector: 'app-admin-settings-page',
  imports: [
    AdminSectionTabs,
    HeadingContent,
    IonButton,
    IonCard,
    IonSelect,
    IonSelectOption,
    IonSkeletonText,
    IonToggle,
  ],
  templateUrl: './admin-settings.page.html',
  styleUrl: './admin-settings.page.scss',
})
export class AdminSettingsPage {
  protected readonly sectionTabs = CONFIGURATION_TABS;
  private readonly settingsService = inject(AdminSettingsService);
  private readonly toast = inject(ToastService);

  readonly settings = resource({ loader: () => this.settingsService.get() });
  readonly errorMessage = computed(() => {
    const error = this.settings.error();
    return error ? getErrorMessage(ApiError.fromHttpError(error)) : null;
  });
  // Lo que muestra el interruptor: sigue a lo guardado y, si falla al
  // guardar, vuelve a como estaba
  readonly isMultiDayChecked = linkedSignal(
    () => this.settings.value()?.multiDayPublishing ?? false,
  );
  readonly lastChange = computed(() => {
    const settings = this.settings.value();
    return settings ? lastChangeText(settings) : '';
  });
  readonly isSaving = signal(false);

  // El umbral elegido; si falla al guardar, vuelve al guardado
  readonly delayThresholdMin = linkedSignal(
    () => this.settings.value()?.delayThresholdMin ?? DEFAULT_DELAY_THRESHOLD_MIN,
  );
  // Las opciones, con el valor guardado aunque no esté entre ellas
  readonly delayThresholdOptions = computed(() =>
    delayThresholdOptions(this.settings.value()?.delayThresholdMin),
  );

  // Las plazas por solicitud elegidas (de 1 a 4); si falla al guardar, las guardadas
  readonly maxSeatsPerRequest = linkedSignal(() => this.settings.value()?.maxSeatsPerRequest ?? 1);
  protected readonly maxSeatsOptions = [1, 2, 3, 4];

  async handleMultiDay(isChecked: boolean): Promise<void> {
    if (isChecked === this.settings.value()?.multiDayPublishing || this.isSaving()) {
      return;
    }
    this.isMultiDayChecked.set(isChecked);
    const isSaved = await this.save(
      { multiDayPublishing: isChecked },
      isChecked
        ? 'Publicar varios días, activado: los conductores ya lo ven.'
        : 'Publicar varios días, desactivado.',
    );
    if (!isSaved) {
      this.isMultiDayChecked.set(!isChecked);
    }
  }

  async handleDelayThreshold(minutes: number): Promise<void> {
    const saved = this.settings.value()?.delayThresholdMin;
    if (minutes === saved || this.isSaving()) {
      return;
    }
    this.delayThresholdMin.set(minutes);
    const isSaved = await this.save(
      { delayThresholdMin: minutes },
      `Se avisará del retraso a partir de ${minutes} min.`,
    );
    if (!isSaved && saved !== undefined) {
      this.delayThresholdMin.set(saved);
    }
  }

  async handleMaxSeats(seats: number): Promise<void> {
    const saved = this.settings.value()?.maxSeatsPerRequest;
    if (seats === saved || this.isSaving()) {
      return;
    }
    this.maxSeatsPerRequest.set(seats);
    const isSaved = await this.save(
      { maxSeatsPerRequest: seats },
      seats === 1
        ? 'Cada persona pide solo su plaza.'
        : `Se pueden pedir hasta ${seats} plazas por solicitud.`,
    );
    if (!isSaved && saved !== undefined) {
      this.maxSeatsPerRequest.set(saved);
    }
  }

  // Guarda un cambio y avisa; devuelve si se ha guardado
  private async save(change: PlatformSettingsChange, successMessage: string): Promise<boolean> {
    this.isSaving.set(true);
    try {
      this.settings.set(await this.settingsService.update(change));
      void this.toast.showSuccess(successMessage);
      return true;
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  handleRetry(): void {
    this.settings.reload();
  }
}
