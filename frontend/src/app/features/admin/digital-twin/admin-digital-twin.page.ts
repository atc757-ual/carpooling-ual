import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonIcon,
  IonSelect,
  IonSelectOption,
  IonSkeletonText,
} from '@ionic/angular';
import {
  carOutline,
  checkmarkDoneOutline,
  hourglassOutline,
  megaphoneOutline,
  navigateOutline,
  peopleOutline,
  personAddOutline,
  personOutline,
  pulseOutline,
  refreshOutline,
  statsChartOutline,
  ticketOutline,
  timeOutline,
} from 'ionicons/icons';
import { AdminEventQuery } from '../../../core/models/admin-event.model';
import { ApiError } from '../../../core/models/api-error.model';
import { AdminOverviewService } from '../../../core/services/admin/admin-overview.service';
import { Pagination } from '../../../shared/components/ui/pagination/pagination';
import { HeadingContent } from '../../../shared/directives/heading-content.directive';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { formatDateTime } from '../incidents/admin-incident-labels';
import { EventPayload } from './event-payload';
import {
  EVENT_TYPE_GROUPS,
  eventEntityLabel,
  eventTypeLabel,
  isKnownEventType,
  overviewKpis,
} from './event-labels';
import { summarizeCalibration } from './calibration-summary';
import { twinKpis, twinSync } from './twin-kpis';

export const PAGE_SIZE = 20;
// El icono de cada cifra (por su nombre); sin icono propio, el de las estadísticas
const KPI_ICONS: Record<string, string> = {
  'Vehículos en viaje': carOutline,
  'Pasajeros a bordo': peopleOutline,
  'Viajes por salir': timeOutline,
  'Viajes terminados': checkmarkDoneOutline,
  'Usuarios activos': personOutline,
  'Viajes publicados hoy': megaphoneOutline,
  'Viajes en curso': navigateOutline,
  'Plazas ofrecidas': ticketOutline,
  'Plazas ocupadas': personAddOutline,
  'Solicitudes pendientes': hourglassOutline,
};
// El día de cada fila del informe de calibración («28 nov.»)
const CALIBRATION_DAY_FORMAT = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/Madrid',
});
// El resumen se refresca solo mientras la pantalla está abierta
export const OVERVIEW_REFRESH_MS = 30_000;
const SKELETON_KPIS = [1, 2, 3, 4, 5];

function errorMessageOf(error: unknown): string | null {
  return error ? getErrorMessage(ApiError.fromHttpError(error)) : null;
}

// Gemelo digital del panel: el estado del gemelo vivo (vehículos, viajes,
// usuarios y su sincronización), el resumen en
// vivo de la plataforma y sus últimos eventos, con el payload al desplegar
// cada uno. El tipo y la página van en la URL, como en Incidencias
@Component({
  selector: 'app-admin-digital-twin-page',
  imports: [
    EventPayload,
    HeadingContent,
    IonButton,
    IonCard,
    IonIcon,
    IonSelect,
    IonSelectOption,
    IonSkeletonText,
    Pagination,
  ],
  templateUrl: './admin-digital-twin.page.html',
  styleUrl: './admin-digital-twin.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDigitalTwinPage {
  private readonly overviewService = inject(AdminOverviewService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  // Parámetros de la URL (withComponentInputBinding)
  readonly type = input<string>();
  readonly offset = input<string>();

  readonly overview = resource({ loader: () => this.overviewService.overview() });
  readonly kpis = computed(() => {
    const overview = this.overview.value();
    return overview ? overviewKpis(overview) : [];
  });
  readonly overviewError = computed(() => errorMessageOf(this.overview.error()));

  readonly twin = resource({ loader: () => this.overviewService.digitalTwin() });
  readonly twinKpis = computed(() => {
    const state = this.twin.value();
    return state ? twinKpis(state) : [];
  });
  // Se lee también fuera de las cifras (el aviso de arriba): con el gemelo en
  // error, value() lanzaría una excepción
  readonly twinSync = computed(() => {
    const state = this.twin.hasValue() ? this.twin.value() : null;
    return state ? twinSync(state) : null;
  });
  readonly twinError = computed(() => errorMessageOf(this.twin.error()));

  // ¿Acierta el gemelo? Lo que predijo frente a lo que pasó, 30 días
  readonly calibration = resource({ loader: () => this.overviewService.calibration() });
  readonly calibrationSummary = computed(() =>
    this.calibration.hasValue() ? summarizeCalibration(this.calibration.value()) : null,
  );
  readonly calibrationRows = computed(() =>
    this.calibration.hasValue()
      ? this.calibration.value().days.map((day) => ({
          ...day,
          label: CALIBRATION_DAY_FORMAT.format(new Date(day.day + 'T12:00:00Z')),
        }))
      : [],
  );
  readonly calibrationError = computed(() => errorMessageOf(this.calibration.error()));

  readonly query = computed<AdminEventQuery>(() => {
    const type = this.type();
    return {
      type: type && isKnownEventType(type) ? type : undefined,
      offset: Math.max(Number(this.offset()) || 0, 0),
      limit: PAGE_SIZE,
    };
  });
  readonly events = resource({
    params: () => this.query(),
    loader: ({ params }) => this.overviewService.listEvents(params),
  });
  readonly rows = computed(() =>
    (this.events.value()?.items ?? []).map((event) => ({
      id: event.id,
      type: eventTypeLabel(event.type),
      entity: eventEntityLabel(event.type, event.sourceEntityId),
      date: formatDateTime(event.occurredAt),
    })),
  );
  readonly total = computed(() => this.events.value()?.total ?? 0);
  readonly eventsError = computed(() => errorMessageOf(this.events.error()));

  // El evento desplegado (uno a la vez)
  readonly expandedId = signal<string | null>(null);

  protected readonly typeGroups = EVENT_TYPE_GROUPS;
  protected readonly refreshIcon = refreshOutline;

  protected kpiIcon(label: string): string {
    return KPI_ICONS[label] ?? statsChartOutline;
  }
  protected readonly skeletonKpis = SKELETON_KPIS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly emptyIcon = pulseOutline;

  constructor() {
    const timer = setInterval(() => {
      this.overview.reload();
      this.twin.reload();
    }, OVERVIEW_REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  handleRefresh(): void {
    this.twin.reload();
    this.overview.reload();
    this.events.reload();
  }

  handleToggle(eventId: string): void {
    this.expandedId.update((current) => (current === eventId ? null : eventId));
  }

  async handleType(value: unknown): Promise<void> {
    await this.navigate({ type: typeof value === 'string' && value ? value : null, offset: null });
  }

  async handleOffset(offset: number): Promise<void> {
    await this.navigate({ offset: offset || null });
  }

  private async navigate(queryParams: Record<string, string | number | null>): Promise<void> {
    this.expandedId.set(null);
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }
}
