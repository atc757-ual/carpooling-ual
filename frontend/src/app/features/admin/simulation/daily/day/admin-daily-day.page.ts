import { Location } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { IonBreadcrumb, IonBreadcrumbs } from '@ionic/angular';
import { HeadingContent } from '../../../../../shared/directives/heading-content.directive';
import { DailyDayDetail } from '../daily-day-detail/daily-day-detail';
import { longDate } from '../daily-labels';

const DAILY_PATH = '/admin/simulation/daily';

// Un día simulado, en su pantalla (como una ejecución): su perfil, el tiempo,
// los retrasos y sus viajes. En una ventana, la tabla de viajes se cortaba en
// el móvil. Se llega desde la tabla de Día a día
@Component({
  selector: 'app-admin-daily-day-page',
  imports: [DailyDayDetail, HeadingContent, IonBreadcrumb, IonBreadcrumbs],
  templateUrl: './admin-daily-day.page.html',
})
export class AdminDailyDayPage {
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  protected readonly dailyPath = DAILY_PATH;

  // Parámetro de la ruta (withComponentInputBinding): «2026-12-09»
  readonly date = input.required<string>();
  readonly title = computed(() => longDate(this.date()));

  // Vuelve a donde se estaba (la página de la tabla) o, si se entró por el
  // enlace, a Día a día
  async handleBack(event?: Event): Promise<void> {
    event?.preventDefault();
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
      this.location.back();
      return;
    }
    await this.router.navigateByUrl(DAILY_PATH);
  }
}
