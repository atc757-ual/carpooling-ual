import { Component, computed, inject, resource, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle } from '@ionic/angular';
import { DailySimulationDay } from '../../../../core/models/admin-daily-simulation.model';
import { rethrowUnlessApiError } from '../../../../core/models/api-error.model';
import { AdminDailySimulationService } from '../../../../core/services/admin/admin-daily-simulation.service';
import { AdminSettingsService } from '../../../../core/services/admin/admin-settings.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { AdminSectionTabs } from '../../../../shared/components/layout/admin-section-tabs/admin-section-tabs';
import { Pagination } from '../../../../shared/components/ui/pagination/pagination';
import { HeadingContent } from '../../../../shared/directives/heading-content.directive';
import { DIGITAL_TWIN_TABS } from '../../admin-sections';
import { DailyChart } from './daily-chart/daily-chart';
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
// La tabla, de 20 en 20 como las listas del panel; la gráfica, todos los días
export const DAYS_PAGE_SIZE = 20;

// Simulación diaria (sintética): la evolución día a día de lo simulado, los
// días (cada uno con su detalle en una ventana) y borrar el historial. No son datos de
// uso real ni prueban la hipótesis (eso son las 30 réplicas de S0–S5)
@Component({
  selector: 'app-admin-daily-simulation-page',
  imports: [
    AdminSectionTabs,
    DailyChart,
    HeadingContent,
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    Pagination,
  ],
  templateUrl: './admin-daily-simulation.page.html',
  styleUrl: './admin-daily-simulation.page.scss',
})
export class AdminDailySimulationPage {
  private readonly dailySimulation = inject(AdminDailySimulationService);
  private readonly settingsService = inject(AdminSettingsService);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);

  protected readonly sectionTabs = DIGITAL_TWIN_TABS;
  protected readonly startDate = START_DATE;
  protected readonly pageSize = DAYS_PAGE_SIZE;

  readonly days = resource({
    loader: () => this.dailySimulation.days({ offset: 0, limit: DAYS_LIMIT }),
  });
  readonly settings = resource({ loader: () => this.settingsService.get() });
  readonly isClearing = signal(false);

  readonly tableOffset = signal(0);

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
  readonly pageRows = computed(() =>
    this.rows().slice(this.tableOffset(), this.tableOffset() + DAYS_PAGE_SIZE),
  );

  // Cada día, en su pantalla: en una ventana, su tabla se cortaba en el móvil
  async handleSelect(day: DailySimulationDay): Promise<void> {
    await this.router.navigateByUrl(`/admin/simulation/daily/${day.date}`);
  }

  handleTableOffset(offset: number): void {
    this.tableOffset.set(offset);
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
      this.tableOffset.set(0);
      this.days.reload();
    } finally {
      this.isClearing.set(false);
    }
  }
}
