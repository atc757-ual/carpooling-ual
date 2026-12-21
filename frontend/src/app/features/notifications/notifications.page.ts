import { ChipButton } from '../../shared/directives/chip-button.directive';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { EmptyState } from '../../shared/components/ui/empty-state/empty-state';
import { LoadingState } from '../../shared/components/ui/loading-state/loading-state';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonChip,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSpinner,
  ModalController,
} from '@ionic/angular';
import {
  alertCircleOutline,
  archiveOutline,
  carOutline,
  chevronBackOutline,
  chevronForwardOutline,
  closeCircleOutline,
  mailOpenOutline,
  mailUnreadOutline,
  notificationsOutline,
  personOutline,
} from 'ionicons/icons';
import { ApiError, rethrowUnlessApiError } from '../../core/models/api-error.model';
import { Trip } from '../../core/models/driver.model';
import { AppNotification, NotificationCategory } from '../../core/models/notification.model';
import { AuthService } from '../../core/services/auth/auth.service';
import {
  NotificationsService,
  NOTIFICATIONS_PAGE_SIZE,
} from '../../core/services/notifications/notifications.service';
import { TripsService } from '../../core/services/trips/trips.service';
import { ToastService } from '../../core/services/ui/toast.service';
import { ActiveModeService } from '../../core/services/users/active-mode.service';
import { formatDateLabel } from '../../shared/components/ui/datetime-field/datetime-field';
import { getErrorMessage } from '../../shared/utils/error-message.util';
import { formatTime } from '../matching/trip-results';
import { openLegalModal } from '../../shared/components/modals/legal-modal/legal-modal';
import { openNotificationTarget } from './notification-target';
import {
  formatElapsed,
  isAdminIncidentNotice,
  isReporterIncidentNotice,
  legalDocumentOf,
  notificationCategory,
  notificationMode,
} from './notification-texts';
import { SectionHeading } from '../../shared/components/layout/section-heading/section-heading';

export interface NotificationItem {
  notification: AppNotification;
  trip: Trip | null;
}

export type NotificationFilter = 'all' | 'unread' | 'read' | NotificationCategory;

export interface FilterOption {
  key: NotificationFilter;
  icon: string;
  labelKey: string;
}

export const NOTIFICATION_FILTERS: readonly FilterOption[] = [
  { key: 'all', icon: archiveOutline, labelKey: 'notifications.all' },
  { key: 'unread', icon: mailUnreadOutline, labelKey: 'notifications.unread' },
  { key: 'travel', icon: carOutline, labelKey: 'notifications.categories.travel' },
  { key: 'account', icon: personOutline, labelKey: 'notifications.categories.account' },
  { key: 'incident', icon: alertCircleOutline, labelKey: 'notifications.categories.incident' },
];

const CATEGORIES: NotificationCategory[] = ['travel', 'account', 'incident'];

// Lo más que da la API en una petición (TMF630: limit máximo 100)
const MAX_RELOAD_LIMIT = 100;

import { routeEnds } from '../trips/my-trips/my-trips-summary';

@Component({
  selector: 'app-notifications',
  imports: [
    SectionHeading,
    EmptyState,
    LoadingState,
    TranslocoPipe,
    IonBadge,
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    ChipButton,
    IonChip,
    IonContent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonSpinner,
  ],
  templateUrl: './notifications.page.html',
  styleUrls: ['./notifications.page.scss'],
})
export class NotificationsPage implements OnInit {
  private readonly notifications = inject(NotificationsService);
  private readonly trips = inject(TripsService);
  private readonly auth = inject(AuthService);
  private readonly activeMode = inject(ActiveModeService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly modalController = inject(ModalController);

  readonly filterOptions = NOTIFICATION_FILTERS;
  readonly category = signal<NotificationCategory | null>(null);
  readonly activeFilter = signal<NotificationFilter>('all');
  readonly readState = signal<boolean | undefined>(undefined);
  readonly offset = signal(0);
  readonly total = signal(0);
  readonly all = signal<NotificationItem[]>([]);
  readonly isLoading = signal(true);
  // Ya llegó una respuesta: al cambiar de filtro, lo que se veía (la lista o
  // la ilustración de vacío) se queda hasta que llega la nueva, sin el
  // spinner en medio (la tarjeta encogía y la ilustración parecía saltar)
  readonly hasLoaded = signal(false);
  readonly error = signal(false);
  readonly unreadCount = this.notifications.unreadCount;
  readonly hasMore = computed(() => this.all().length < this.total());
  readonly categoryOptions = CATEGORIES;
  readonly categoryIcons: Record<NotificationCategory, string> = {
    travel: carOutline,
    account: personOutline,
    incident: alertCircleOutline,
  };
  readonly pageNumber = computed(() => Math.floor(this.offset() / NOTIFICATIONS_PAGE_SIZE) + 1);
  readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.total() / NOTIFICATIONS_PAGE_SIZE)),
  );
  readonly emptyHeadingKey = computed(() => {
    const filter = this.activeFilter();
    if (filter === 'all') {
      return 'notifications.emptyAll';
    }
    if (filter === 'unread') {
      return 'notifications.emptyUnread';
    }
    return 'notifications.emptyCategory';
  });
  readonly emptyHintKey = computed(() =>
    this.activeFilter() === 'unread' ? 'notifications.emptyUnreadHint' : 'notifications.emptyHint',
  );
  // Los números de «1–10 de 23» (el texto lo pone la traducción)
  readonly pageRange = computed(() => {
    if (this.total() === 0) return { from: 0, to: 0, total: 0 };
    return {
      from: this.offset() + 1,
      to: Math.min(this.offset() + NOTIFICATIONS_PAGE_SIZE, this.total()),
      total: this.total(),
    };
  });

  private hasEntered = false;
  // El primero de los que se ven: 0 con «Ver más» y el de la página en escritorio
  private windowStart = 0;

  protected readonly pageSize = NOTIFICATIONS_PAGE_SIZE;
  protected readonly allIcon = notificationsOutline;
  protected readonly emptyIcon = notificationsOutline;
  protected readonly errorIcon = alertCircleOutline;
  protected readonly readIcon = mailOpenOutline;
  protected readonly unreadIcon = mailUnreadOutline;
  protected readonly previousIcon = chevronBackOutline;
  protected readonly nextIcon = chevronForwardOutline;
  protected readonly filterActionIcon = chevronForwardOutline;
  protected readonly closeIcon = closeCircleOutline;
  protected readonly categoryOf = notificationCategory;

  // Siempre se entra en «Todas»: los no leídos ya destacan (fondo y borde
  // azules) y van arriba, y no desaparecen de la lista al abrirlos
  ngOnInit(): void {
    void this.loadPage(true);
  }

  // Ionic guarda la pantalla al salir: al volver (p. ej. desde la campana
  // tras llegar un aviso) se pide de nuevo la primera página, con el filtro
  // elegido. La primera vez ya la pide ngOnInit
  ionViewWillEnter(): void {
    if (this.hasEntered) {
      void this.reloadShown();
    }
    this.hasEntered = true;
  }

  // Al volver (p. ej. tras abrir un aviso) se piden otra vez todos los que se
  // veían, desde el primero, para no perder los de «Ver más» y que salgan los
  // nuevos arriba. Con más de MAX_RELOAD_LIMIT cargados, solo esos
  private async reloadShown(): Promise<void> {
    const shown = this.offset() - this.windowStart + NOTIFICATIONS_PAGE_SIZE;
    const limit = Math.min(shown, MAX_RELOAD_LIMIT);
    this.offset.set(this.windowStart + limit - NOTIFICATIONS_PAGE_SIZE);
    await this.loadPage(true, { offset: this.windowStart, limit });
  }

  async handleFilter(filter: NotificationFilter): Promise<void> {
    const widths = this.chipWidths();
    this.activeFilter.set(filter);
    afterNextRender(() => this.animateChips(widths), { injector: this.injector });
    if (CATEGORIES.includes(filter as NotificationCategory)) {
      this.category.set(filter as NotificationCategory);
      this.readState.set(undefined);
    } else if (filter === 'unread') {
      this.category.set(null);
      this.readState.set(false);
    } else if (filter === 'read') {
      this.category.set(null);
      this.readState.set(true);
    } else {
      this.category.set(null);
      this.readState.set(undefined);
    }
    this.offset.set(0);
    await this.loadPage(true);
  }

  async handleCategory(value: unknown): Promise<void> {
    const selected =
      typeof value === 'string' && CATEGORIES.includes(value as NotificationCategory)
        ? (value as NotificationCategory)
        : null;
    await this.handleFilter(selected ?? 'all');
  }

  // El ancho de cada chip de filtro antes del cambio
  private chipWidths(): Map<HTMLElement, number> {
    const chips = this.host.nativeElement.querySelectorAll<HTMLElement>(
      '.notifications__filters ion-chip',
    );
    return new Map([...chips].map((chip) => [chip, chip.getBoundingClientRect().width]));
  }

  // El elegido se abre y el anterior se cierra poco a poco, como en Gmail: el
  // ancho «automático» de un chip en una fila flex no se puede animar con CSS
  // (tampoco en Safari), así que se mide antes y después y se anima de uno a
  // otro (FLIP). Sin movimiento si el sistema pide reducirlo
  private animateChips(before: Map<HTMLElement, number>): void {
    // En el móvil la fila se desplaza: la elegida, a la vista
    this.host.nativeElement
      .querySelector<HTMLElement>('.notifications__filter-chip--selected')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const [chip, from] of before) {
      const to = chip.getBoundingClientRect().width;
      if (typeof chip.animate !== 'function' || Math.abs(to - from) < 1) continue;
      chip.animate(
        [
          { width: `${from}px`, flex: 'none', boxSizing: 'border-box' },
          { width: `${to}px`, flex: 'none', boxSizing: 'border-box' },
        ],
        { duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      );
    }
  }

  async handleSelectCategory(category: NotificationCategory | null): Promise<void> {
    await this.handleFilter(category ?? 'all');
  }

  async handleOffset(offset: number): Promise<void> {
    this.offset.set(offset);
    await this.loadPage(true);
  }

  async handlePreviousPage(): Promise<void> {
    await this.handleOffset(Math.max(this.offset() - NOTIFICATIONS_PAGE_SIZE, 0));
  }

  async handleNextPage(): Promise<void> {
    if (this.offset() + NOTIFICATIONS_PAGE_SIZE < this.total()) {
      await this.handleOffset(this.offset() + NOTIFICATIONS_PAGE_SIZE);
    }
  }

  async handleLoadMore(): Promise<void> {
    if (this.isLoading() || !this.hasMore()) return;
    this.offset.update((offset) => offset + NOTIFICATIONS_PAGE_SIZE);
    await this.loadPage(false);
  }

  handleRetry(): void {
    void this.loadPage(true);
  }

  protected tripDepartureInfo(trip: Trip): string {
    const day = formatDateLabel(new Date(trip.departureAt).toLocaleDateString('sv-SE'));
    return `${day} · ${formatTime(trip.departureAt)}`;
  }

  // Solo el destino: con el día y la hora basta para reconocer el viaje
  protected tripDestination(trip: Trip): string {
    return routeEnds(trip).destination;
  }

  protected elapsed(notification: AppNotification): string {
    return formatElapsed(notification.createdAt, new Date());
  }

  async handleOpen({ notification }: NotificationItem): Promise<void> {
    try {
      if (!notification.isRead) {
        await this.notifications.markRead(notification.id);
        if (this.readState() === false) {
          this.all.update((items) =>
            items.filter((item) => item.notification.id !== notification.id),
          );
          this.total.update((total) => Math.max(total - 1, 0));
        } else {
          this.all.update((items) =>
            items.map((item) =>
              item.notification.id === notification.id
                ? { ...item, notification: { ...item.notification, isRead: true } }
                : item,
            ),
          );
        }
      }
      const document = legalDocumentOf(notification.type);
      if (document !== null) {
        await openLegalModal(this.modalController, document);
        return;
      }
      // Sin nada que abrir se queda en Avisos: sin modo y sin incidencia que
      // le toque (la de su reporte, o la del panel si es administrador)
      const opensIncident =
        isReporterIncidentNotice(notification.type) ||
        (isAdminIncidentNotice(notification.type) && this.auth.hasProfile('admin'));
      if (notificationMode(notification.type) === null && !opensIncident) {
        return;
      }
      await openNotificationTarget(
        { router: this.router, auth: this.auth, activeMode: this.activeMode },
        {
          type: notification.type,
          tripId: notification.trip?.id,
          requestId: notification.request?.id,
          incidentId: notification.incident?.id,
        },
      );
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
    }
  }

  // Sin pageRange, la página de offset; replace, si sustituye a lo que se veía
  private async loadPage(
    replace: boolean,
    pageRange?: { offset: number; limit: number },
  ): Promise<void> {
    const range = pageRange ?? { offset: this.offset(), limit: NOTIFICATIONS_PAGE_SIZE };
    if (replace) {
      this.windowStart = range.offset;
    }
    this.isLoading.set(true);
    this.error.set(false);
    try {
      const options: {
        offset: number;
        limit?: number;
        category?: NotificationCategory;
        isRead?: boolean;
      } = {
        offset: range.offset,
        category: this.category() ?? undefined,
      };
      if (range.limit !== NOTIFICATIONS_PAGE_SIZE) {
        options.limit = range.limit;
      }
      if (this.readState() !== undefined) {
        options.isRead = this.readState();
      }
      const page = await this.notifications.list(options);
      const tripIds = [...new Set(page.items.flatMap(({ trip }) => (trip ? [trip.id] : [])))];
      const trips = new Map(
        await Promise.all(
          tripIds.map(async (id) => {
            try {
              return [id, await this.trips.getTrip(id)] as const;
            } catch (error) {
              rethrowUnlessApiError(error);
              return [id, null] as const;
            }
          }),
        ),
      );
      const mapped = page.items.map((notification) => ({
        notification,
        trip: notification.trip === null ? null : (trips.get(notification.trip.id) ?? null),
      }));
      this.total.set(page.total);
      this.all.update((items) => (replace ? mapped : [...items, ...mapped]));
    } catch (error) {
      this.error.set(true);
      if (replace) this.all.set([]);
      if (!replace) this.offset.update((offset) => Math.max(offset - NOTIFICATIONS_PAGE_SIZE, 0));
      rethrowUnlessApiError(error);
    } finally {
      this.isLoading.set(false);
      this.hasLoaded.set(true);
    }
  }
}
