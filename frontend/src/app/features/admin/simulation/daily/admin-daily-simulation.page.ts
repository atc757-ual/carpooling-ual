import { Component, computed, inject, linkedSignal, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonCard } from '@ionic/angular';
import { DailySimulationDay } from '../../../../core/models/admin-daily-simulation.model';
import { rethrowUnlessApiError } from '../../../../core/models/api-error.model';
import { AdminDailySimulationService } from '../../../../core/services/admin/admin-daily-simulation.service';
import { AdminSettingsService } from '../../../../core/services/admin/admin-settings.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { AdminSectionTabs } from '../../../../shared/components/layout/admin-section-tabs/admin-section-tabs';
import { HeadingContent } from '../../../../shared/directives/heading-content.directive';
import { DIGITAL_TWIN_TABS } from '../../admin-sections';
import { DailyChart } from './daily-chart/daily-chart';
import { DailyDayDetail } from './daily-day-detail/daily-day-detail';
import {
  dayTypeLabel,
  formatNumber,
  formatPct,
  shortDate,
  STATUS_LABELS,
  weatherLabel,
} from './daily-labels';

// Todo el historial de un curso cabe en una página (unos 280 días)
const DAYS_LIMIT = 100;
const START_DATE = '02/12/2026';

// Simulación diaria (sintética): la evolución día a día de lo simulado, el
// detalle de cada día con sus viajes y borrar el historial. No son datos de
// uso real ni prueban la hipótesis (eso son las 30 réplicas de S0–S5)
@Component({
  selector: 'app-admin-daily-simulation-page',
  imports: [
    AdminSectionTabs,
    DailyChart,
    DailyDayDetail,
    HeadingContent,
    IonButton,
    IonCard,
    RouterLink,
  ],
  templateUrl: './admin-daily-simulation.page.html',
  styleUrl: './admin-daily-simulation.page.scss',
})
export class AdminDailySimulationPage {
  private readonly dailySimulation = inject(AdminDailySimulationService);
  private readonly settingsService = inject(AdminSettingsService);
  private readonly confirm = inject(ConfirmService);

  protected readonly sectionTabs = DIGITAL_TWIN_TABS;
  protected readonly startDate = START_DATE;

  readonly days = resource({
    loader: () => this.dailySimulation.days({ offset: 0, limit: DAYS_LIMIT }),
  });
  readonly settings = resource({ loader: () => this.settingsService.get() });
  readonly isClearing = signal(false);

  // El día abierto: por defecto, el último simulado
  readonly selectedDate = linkedSignal<string | null>(() => {
    const items = this.days.value()?.items ?? [];
    return items.find((day) => day.summary !== null)?.date ?? items[0]?.date ?? null;
  });

  readonly items = computed(() => this.days.value()?.items ?? []);
  readonly simulatedCount = computed(() => this.items().filter((day) => day.summary).length);
  readonly withoutWeatherCount = computed(
    () => this.items().filter((day) => day.status === 'no_weather').length,
  );
  readonly rows = computed(() =>
    this.items().map((day) => ({
      day,
      date: shortDate(day.date),
      type: dayTypeLabel(day),
      weather: weatherLabel(day),
      avoided: day.summary ? formatPct(day.summary.vehiclesAvoidedPct) : '—',
      covered: day.summary ? formatPct(day.summary.requestsCoveredPct) : '—',
      occupancy: day.summary ? formatNumber(day.summary.averageOccupancy) : '—',
      status: STATUS_LABELS[day.status],
    })),
  );

  handleSelect(day: DailySimulationDay): void {
    this.selectedDate.set(day.date);
  }

  async handleClear(): Promise<void> {
    const isConfirmed = await this.confirm.ask({
      header: '¿Borrar el historial sintético?',
      message:
        'Se borran todos los días simulados y sus viajes. Si la simulación diaria sigue encendida, los días que falten se vuelven a simular.',
      confirmText: 'Borrar el historial',
      cancelText: 'Cancelar',
    });
    if (!isConfirmed) return;
    this.isClearing.set(true);
    try {
      await this.dailySimulation.clear().catch(rethrowUnlessApiError);
      this.days.reload();
    } finally {
      this.isClearing.set(false);
    }
  }
}
