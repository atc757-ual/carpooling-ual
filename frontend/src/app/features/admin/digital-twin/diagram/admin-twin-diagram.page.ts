import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSkeletonText,
} from '@ionic/angular';
import { arrowBackOutline } from 'ionicons/icons';
import { ApiError } from '../../../../core/models/api-error.model';
import { TwinKind } from '../../../../core/models/digital-twin.model';
import { AdminOverviewService } from '../../../../core/services/admin/admin-overview.service';
import { AdminTripsService } from '../../../../core/services/admin/admin-trips.service';
import { AdminSectionTabs } from '../../../../shared/components/layout/admin-section-tabs/admin-section-tabs';
import { HeadingContent } from '../../../../shared/directives/heading-content.directive';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { DIGITAL_TWIN_TABS } from '../../admin-sections';
import { TwinLagChart } from './twin-lag-chart/twin-lag-chart';
import { LoopPulse, TwinLoop } from './twin-loop/twin-loop';
import { TwinTripView } from './twin-trip-view/twin-trip-view';
import { activityLine, shortId } from './twin-diagram.util';

// Cada cuánto se pide el estado del gemelo: bastante para ver moverse el
// bucle sin cargar el servidor (el gemelo se sincroniza cada 250 ms)
export const DIAGRAM_REFRESH_MS = 2000;
// Los viajes en curso cambian menos: uno de cada 5 refrescos (10 s)
const TRIPS_EVERY = 5;
// Lo que dura el pulso del bucle tras un cambio
const PULSE_MS = 1500;
const TRIPS_LIMIT = 20;
const DIAGRAM_PATH = '/admin/digital-twin/diagram';

// Esquema del gemelo: el bucle con sus cifras en vivo, la actividad reciente
// y el retraso de la sincronización; al elegir un viaje en curso, lo que el
// gemelo piensa de él (mapa y recogidas estimadas)
@Component({
  selector: 'app-admin-twin-diagram-page',
  imports: [
    AdminSectionTabs,
    HeadingContent,
    IonButton,
    IonCard,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonSkeletonText,
    TwinLagChart,
    TwinLoop,
    TwinTripView,
  ],
  templateUrl: './admin-twin-diagram.page.html',
  styleUrls: ['../twin-cards.scss', './admin-twin-diagram.page.scss'],
})
export class AdminTwinDiagramPage {
  private readonly overviewService = inject(AdminOverviewService);
  private readonly tripsService = inject(AdminTripsService);
  private readonly router = inject(Router);

  // El viaje elegido (?trip=), de la URL
  readonly trip = input<string>();

  readonly twin = resource({ loader: () => this.overviewService.digitalTwin() });
  readonly trips = resource({
    loader: () => this.tripsService.list({ status: 'in_progress', offset: 0, limit: TRIPS_LIMIT }),
  });
  readonly tripTwin = resource({
    params: () => this.trip(),
    loader: ({ params }) => this.overviewService.tripTwin(params),
  });

  readonly pulse = signal<LoopPulse>(null);
  readonly activeTwins = signal<readonly TwinKind[]>([]);
  private readonly now = signal(Date.now());
  private lastSequence: number | null = null;
  private lastActions: number | null = null;
  private pulseTimer: ReturnType<typeof setTimeout> | undefined;

  readonly state = computed(() => (this.twin.hasValue() ? this.twin.value() : null));
  readonly syncText = computed(() => {
    const state = this.state();
    if (state === null) {
      return 'Conectando con el gemelo…';
    }
    if (!state.isLive) {
      return 'Arrancando: el gemelo reproduce los eventos desde el principio.';
    }
    const seconds = state.syncedAt
      ? Math.max(0, Math.round((this.now() - new Date(state.syncedAt).getTime()) / 1000))
      : null;
    const synced = seconds === null ? '' : ` · sincronizado hace ${seconds} s`;
    const idle = state.activity.recent.length === 0 ? ' · en espera de eventos' : '';
    return `En vivo${synced}${idle}`;
  });
  readonly activity = computed(() =>
    (this.state()?.activity.recent ?? []).map((entry, index) => activityLine(entry, index)),
  );
  // Lo último que ha pasado, para el lector de pantalla
  readonly latest = computed(() => {
    const line = this.activity()[0];
    return line ? `${line.title}. ${line.detail}` : '';
  });
  readonly tripRows = computed(() =>
    (this.trips.hasValue() ? this.trips.value().items : []).map((row) => ({
      id: row.id,
      code: row.code,
      route: `${row.originName ?? 'Origen'} → ${row.destinationName ?? 'Destino'}`,
    })),
  );
  readonly selectedTrip = computed(() => {
    const id = this.trip();
    if (!id) {
      return null;
    }
    const row = this.tripRows().find((trip) => trip.id === id);
    return row ? `${row.code} · ${row.route}` : `Viaje ${shortId(id)}`;
  });
  readonly tripError = computed(() => {
    const error = this.tripTwin.error();
    return error ? getErrorMessage(ApiError.fromHttpError(error)) : null;
  });
  readonly twinError = computed(() => {
    const error = this.twin.error();
    return error ? getErrorMessage(ApiError.fromHttpError(error)) : null;
  });

  protected readonly sectionTabs = DIGITAL_TWIN_TABS;
  protected readonly backIcon = arrowBackOutline;

  constructor() {
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      this.now.set(Date.now());
      this.twin.reload();
      if (this.trip()) {
        this.tripTwin.reload();
      }
      if (ticks % TRIPS_EVERY === 0) {
        this.trips.reload();
      }
    }, DIAGRAM_REFRESH_MS);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      clearInterval(timer);
      clearTimeout(this.pulseTimer);
    });
    // Ilumina el tramo del bucle que se ha movido desde el último refresco
    effect(() => this.detectChange());
  }

  async handleTrip(tripId: string | null): Promise<void> {
    await this.router.navigate([DIAGRAM_PATH], { queryParams: { trip: tripId } });
  }

  private detectChange(): void {
    const state = this.state();
    if (state === null) {
      return;
    }
    const { lastSequence, activity } = state;
    const actions = activity.delayNotices + activity.seatsReleased;
    const isFirst = this.lastSequence === null;
    const hasActions = !isFirst && actions > (this.lastActions ?? 0);
    const hasEvents = !isFirst && lastSequence > (this.lastSequence ?? 0);
    this.lastSequence = lastSequence;
    this.lastActions = actions;
    if (!hasActions && !hasEvents) {
      return;
    }
    this.pulse.set(hasActions ? 'action' : 'event');
    this.activeTwins.set(activity.recent[0]?.twins ?? []);
    clearTimeout(this.pulseTimer);
    this.pulseTimer = setTimeout(() => this.pulse.set(null), PULSE_MS);
  }
}
