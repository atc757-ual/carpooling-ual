import { Component, computed, DestroyRef, effect, inject, resource, signal } from '@angular/core';
import {
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonItem,
  IonLabel,
  IonList,
  IonSkeletonText,
  ModalController,
} from '@ionic/angular';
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
import { openTwinTripModal } from './twin-trip-modal/twin-trip-modal';
import { activityLine } from './twin-diagram.util';

// Cada cuánto se pide el estado del gemelo: bastante para ver moverse el
// bucle sin cargar el servidor (el gemelo se sincroniza cada 250 ms)
export const DIAGRAM_REFRESH_MS = 2000;
// Los viajes en curso cambian menos: uno de cada 5 refrescos (10 s)
const TRIPS_EVERY = 5;
// Lo que dura el pulso del bucle tras un cambio
const PULSE_MS = 1500;
const TRIPS_LIMIT = 20;

// Esquema del gemelo: el bucle con sus cifras en vivo, la actividad reciente
// y el retraso de la sincronización; al elegir un viaje en curso, lo que el
// gemelo piensa de él (mapa y recogidas estimadas), en una ventana
@Component({
  selector: 'app-admin-twin-diagram-page',
  imports: [
    AdminSectionTabs,
    HeadingContent,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonItem,
    IonLabel,
    IonList,
    IonSkeletonText,
    TwinLagChart,
    TwinLoop,
  ],
  templateUrl: './admin-twin-diagram.page.html',
  styleUrls: ['../twin-cards.scss', './admin-twin-diagram.page.scss'],
})
export class AdminTwinDiagramPage {
  private readonly overviewService = inject(AdminOverviewService);
  private readonly tripsService = inject(AdminTripsService);
  private readonly modalController = inject(ModalController);

  readonly twin = resource({ loader: () => this.overviewService.digitalTwin() });
  readonly trips = resource({
    loader: () => this.tripsService.list({ status: 'in_progress', offset: 0, limit: TRIPS_LIMIT }),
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
  readonly twinError = computed(() => {
    const error = this.twin.error();
    return error ? getErrorMessage(ApiError.fromHttpError(error)) : null;
  });

  protected readonly sectionTabs = DIGITAL_TWIN_TABS;

  constructor() {
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      this.now.set(Date.now());
      this.twin.reload();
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

  handleTrip(row: { id: string; code: string; route: string }): Promise<void> {
    return openTwinTripModal(this.modalController, {
      id: row.id,
      title: `${row.code} · ${row.route}`,
    });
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
