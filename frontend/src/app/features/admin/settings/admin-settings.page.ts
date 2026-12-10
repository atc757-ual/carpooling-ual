import { Component, computed, inject, input, linkedSignal, resource, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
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
import { ExternalMailRecipients } from './external-mail-recipients/external-mail-recipients';
import {
  FilterChipOption,
  FilterChips,
} from '../../../shared/components/ui/filter-chips/filter-chips';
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

// Las tarjetas de Ajustes, como los catálogos: una pastilla por tarjeta y se
// ve solo la elegida (en la URL, ?section=)
export type SettingsSection = 'recurring' | 'delay' | 'seats' | 'mail' | 'daily';
export const SETTINGS_SECTIONS: FilterChipOption[] = [
  { value: 'recurring', label: 'Viajes recurrentes' },
  { value: 'delay', label: 'Avisos del viaje' },
  { value: 'seats', label: 'Plazas máximas' },
  { value: 'mail', label: 'Correos' },
  { value: 'daily', label: 'Simulación diaria' },
];
const SECTION_VALUES: ReadonlySet<string> = new Set(SETTINGS_SECTIONS.map(({ value }) => value));

// La tarjeta de la URL; sin ella o con una que no existe, la primera
export function toSettingsSection(value: string | undefined): SettingsSection {
  return value !== undefined && SECTION_VALUES.has(value)
    ? (value as SettingsSection)
    : 'recurring';
}

// Lo que explica el interruptor de los correos reales: a quién llegan por el
// servidor real o por qué no se puede encender
export function externalMailHint(settings: AdminPlatformSettings | undefined): string {
  if (!settings?.externalMailAvailable) {
    return 'El servidor no tiene un servidor SMTP real (EXTERNAL_SMTP_* en su .env): todos los correos van a Mailpit.';
  }
  if (settings.externalMailRecipients.length === 0) {
    return 'Añade abajo quién los recibe: sin ninguna dirección, todos siguen yendo a Mailpit.';
  }
  return 'Encendido, los correos a las direcciones de abajo salen por el servidor SMTP real; el resto sigue yendo a Mailpit.';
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
    ExternalMailRecipients,
    FilterChips,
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
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  // Parámetro de la URL (withComponentInputBinding)
  readonly section = input<string>();
  readonly selectedSection = computed(() => toSettingsSection(this.section()));
  protected readonly sectionOptions = SETTINGS_SECTIONS;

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
  // En la columna de 4, que se ve siempre: sin ajustes cargados (o con error
  // al cargarlos), vacío
  readonly lastChange = computed(() =>
    this.settings.hasValue() ? lastChangeText(this.settings.value()) : '',
  );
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

  // La simulación diaria (sintética) y su escenario; si falla al guardar,
  // vuelven a como estaban
  readonly isDailyChecked = linkedSignal(() => this.settings.value()?.dailySimulation ?? false);
  readonly dailyScenario = linkedSignal(
    () => this.settings.value()?.dailySimulationScenario ?? 'S1',
  );
  protected readonly dailyScenarioOptions = ['S1', 'S2', 'S3', 'S4', 'S5'];

  async handleDaily(isChecked: boolean): Promise<void> {
    if (isChecked === this.settings.value()?.dailySimulation || this.isSaving()) {
      return;
    }
    this.isDailyChecked.set(isChecked);
    const isSaved = await this.save(
      { dailySimulation: isChecked },
      isChecked
        ? 'Simulación diaria encendida: se simulan los días que faltan.'
        : 'Simulación diaria apagada: los días ya simulados se quedan.',
    );
    if (!isSaved) {
      this.isDailyChecked.set(!isChecked);
    }
  }

  async handleDailyScenario(scenario: string): Promise<void> {
    const saved = this.settings.value()?.dailySimulationScenario;
    if (scenario === saved || this.isSaving()) {
      return;
    }
    this.dailyScenario.set(scenario);
    const isSaved = await this.save(
      { dailySimulationScenario: scenario },
      `Los días nuevos se simulan con ${scenario}.`,
    );
    if (!isSaved && saved !== undefined) {
      this.dailyScenario.set(saved);
    }
  }

  // El margen horario de la simulación diaria (0: el del escenario), el
  // guardado aunque no esté entre las opciones (p. ej. tras una sugerencia)
  readonly dailyTimeWindow = linkedSignal(
    () => this.settings.value()?.dailySimulationTimeWindowMin ?? 0,
  );
  readonly dailyTimeWindowOptions = computed(() =>
    [...new Set([0, 15, 25, 35, 45, 60, this.dailyTimeWindow()])].sort((a, b) => a - b),
  );

  async handleDailyTimeWindow(minutes: number): Promise<void> {
    const saved = this.settings.value()?.dailySimulationTimeWindowMin;
    if (minutes === saved || this.isSaving()) {
      return;
    }
    this.dailyTimeWindow.set(minutes);
    const isSaved = await this.save(
      { dailySimulationTimeWindowMin: minutes },
      minutes === 0
        ? 'Los días nuevos usan el margen del escenario.'
        : `Los días nuevos se simulan con un margen de ${minutes} min.`,
    );
    if (!isSaved && saved !== undefined) {
      this.dailyTimeWindow.set(saved);
    }
  }

  // Los correos reales: como el resto de interruptores, vuelve a como estaba
  // si falla al guardar
  readonly isExternalMailChecked = linkedSignal(
    () => this.settings.value()?.externalMailDelivery ?? false,
  );
  readonly externalMailHint = computed(() => externalMailHint(this.settings.value()));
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

  async handleExternalMail(isChecked: boolean): Promise<void> {
    if (isChecked === this.settings.value()?.externalMailDelivery || this.isSaving()) {
      return;
    }
    this.isExternalMailChecked.set(isChecked);
    const isSaved = await this.save(
      { externalMailDelivery: isChecked },
      isChecked
        ? 'Correos reales, activados: salen por el servidor SMTP real.'
        : 'Correos reales, desactivados: todos van a Mailpit.',
    );
    if (!isSaved) {
      this.isExternalMailChecked.set(!isChecked);
    }
  }

  async handleRecipients(recipients: string[]): Promise<void> {
    if (this.isSaving()) {
      return;
    }
    await this.save({ externalMailRecipients: recipients }, 'Lista de direcciones guardada.');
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

  async handleSection(value: string | null): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { section: value },
      queryParamsHandling: 'merge',
    });
  }

  handleRetry(): void {
    this.settings.reload();
  }
}
