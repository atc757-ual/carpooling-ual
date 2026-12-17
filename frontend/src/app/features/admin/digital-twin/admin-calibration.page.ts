import { Component, computed, inject, resource, signal } from '@angular/core';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonSkeletonText,
} from '@ionic/angular';
import { ApiError } from '../../../core/models/api-error.model';
import { AdminOverviewService } from '../../../core/services/admin/admin-overview.service';
import { AdminSectionTabs } from '../../../shared/components/layout/admin-section-tabs/admin-section-tabs';
import { Pagination } from '../../../shared/components/ui/pagination/pagination';
import { HeadingContent } from '../../../shared/directives/heading-content.directive';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { DIGITAL_TWIN_TABS } from '../admin-sections';
import { summarizeCalibration } from './calibration-summary';

// El día de cada fila del informe («28 nov.»)
const DAY_FORMAT = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/Madrid',
});
const SKELETON_KPIS = [1, 2, 3, 4];
// Los 30 días, de 10 en 10 (en la columna de 8, sin alargar la página)
export const CALIBRATION_PAGE_SIZE = 10;

// Calibración del gemelo (pestaña de Gemelo digital): ¿acierta? Lo que predijo
// frente a lo que pasó en 30 días, con la puntualidad de las recogidas y el
// acierto de los avisos de retraso
@Component({
  selector: 'app-admin-calibration-page',
  imports: [
    AdminSectionTabs,
    HeadingContent,
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonSkeletonText,
    Pagination,
  ],
  templateUrl: './admin-calibration.page.html',
  styleUrls: ['./twin-cards.scss', './admin-calibration.page.scss'],
})
export class AdminCalibrationPage {
  private readonly overviewService = inject(AdminOverviewService);

  readonly calibration = resource({ loader: () => this.overviewService.calibration() });
  readonly calibrationSummary = computed(() =>
    this.calibration.hasValue() ? summarizeCalibration(this.calibration.value()) : null,
  );
  readonly calibrationRows = computed(() =>
    this.calibration.hasValue()
      ? this.calibration.value().days.map((day) => ({
          ...day,
          label: DAY_FORMAT.format(new Date(day.day + 'T12:00:00Z')),
        }))
      : [],
  );
  protected readonly pageSize = CALIBRATION_PAGE_SIZE;
  readonly tableOffset = signal(0);
  readonly pageRows = computed(() =>
    this.calibrationRows().slice(this.tableOffset(), this.tableOffset() + CALIBRATION_PAGE_SIZE),
  );
  readonly calibrationError = computed(() => {
    const error = this.calibration.error();
    return error ? getErrorMessage(ApiError.fromHttpError(error)) : null;
  });

  protected readonly sectionTabs = DIGITAL_TWIN_TABS;
  protected readonly skeletonKpis = SKELETON_KPIS;
}
