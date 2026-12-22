import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  OnInit,
  signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import {
  IonBreadcrumb,
  IonBreadcrumbs,
  IonButton,
  IonButtons,
  IonHeader,
  IonIcon,
  IonLabel,
  IonRouterLink,
  type IonRouterOutlet,
  IonSpinner,
  IonTabBar,
  IonTabButton,
  IonTabs,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { filter, map } from 'rxjs';
import {
  addCircleOutline,
  arrowBackOutline,
  carSportOutline,
  chatbubblesOutline,
  helpCircleOutline,
  homeOutline,
  logoGithub,
  logoLinkedin,
  logOutOutline,
  mapOutline,
  notificationsOutline,
  personOutline,
  searchOutline,
} from 'ionicons/icons';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { BackButtonPlugin } from '../../core/plugins/back-button-plugin';
import { LIVE_PATH, WELCOME_PATH } from '../../core/guards/redirect-paths';
import { AuthService } from '../../core/services/auth/auth.service';
import { confirmLogout } from '../../core/services/auth/confirm-logout';
import { ConfirmService } from '../../core/services/ui/confirm.service';
import { ApiError, rethrowUnlessApiError } from '../../core/models/api-error.model';
import { TripEntryResponse } from '../../core/models/my-trips.model';
import { SeatRequest } from '../../core/models/seat-request.model';
import { TripsService } from '../../core/services/trips/trips.service';
import { AppContextService } from '../../core/services/ui/app-context.service';
import { HeadingContentService } from '../../core/services/ui/heading-content.service';
import { LanguageService } from '../../core/services/ui/language.service';
import { NavigationHistoryService } from '../../core/services/ui/navigation-history.service';
import { DriverTrackingService } from '../../core/services/drivers/driver-tracking.service';
import { ChatService, LiveTrip } from '../../core/services/chat/chat.service';
import { PermissionPromptsService } from '../../core/services/push/permission-prompts.service';
import { WelcomeTourService } from '../../core/services/ui/welcome-tour.service';
import { PushNotificationsService } from '../../core/services/push/push-notifications.service';
import { openNotificationTarget } from '../notifications/notification-target';
import { NotificationsService } from '../../core/services/notifications/notifications.service';
import { ActiveModeService, TravelMode } from '../../core/services/users/active-mode.service';
import { BrandGreeting } from '../../shared/components/ui/brand-greeting/brand-greeting';
import { findTabHeading } from '../../core/models/tab-heading.model';
import { NextDepartureService, shortDeparture } from './next-departure.service';
import { MyTripsChangesService } from '../../core/services/trips/my-trips-changes.service';
import { focusPageContent } from './skip-to-content';
import { keepChromeInActivePage } from './tabs-chrome';
import { bestEffort } from '../../shared/utils/best-effort.util';

interface Tab {
  // Ruta bajo /tabs
  path: string;
  labelKey: string;
  icon: string;
}

const TRIPS_TAB: Tab = { path: 'trips', labelKey: 'common.nav.trips', icon: mapOutline };
const SEARCH_TAB: Tab = { path: 'search', labelKey: 'common.nav.search', icon: searchOutline };
const PUBLISH_TAB: Tab = {
  path: 'publish',
  labelKey: 'common.nav.publish',
  icon: addCircleOutline,
};
const MESSAGES_TAB: Tab = {
  path: 'messages',
  labelKey: 'common.nav.messages',
  icon: chatbubblesOutline,
};
// El contorno de chatbubbles-outline (Ionicons, MIT): al llegar un mensaje,
// un trazo azul lo recorre por encima del icono
export const MESSAGES_TRACE_PATHS = [
  'M431 320.6c-1-3.6 1.2-8.6 3.3-12.2a34 34 0 0 1 2.1-3.1A162 162 0 0 0 464 215c.3-92.2-77.5-167-173.7-167-83.9 0-153.9 57.1-170.3 132.9a160.7 160.7 0 0 0-3.7 34.2c0 92.3 74.8 169.1 171 169.1 15.3 0 35.9-4.6 47.2-7.7s22.5-7.2 25.4-8.3a26.4 26.4 0 0 1 9.3-1.7 26 26 0 0 1 10.1 2l56.7 20.1a13.5 13.5 0 0 0 3.9 1 8 8 0 0 0 8-8 13 13 0 0 0-.5-2.7Z',
  'M66.46 232a146.23 146.23 0 0 0 6.39 152.67c2.31 3.49 3.61 6.19 3.21 8s-11.93 61.87-11.93 61.87a8 8 0 0 0 2.71 7.68A8.17 8.17 0 0 0 72 464a7.3 7.3 0 0 0 2.91-.6l56.21-22a15.7 15.7 0 0 1 12 .2c18.94 7.38 39.88 12 60.83 12A159.2 159.2 0 0 0 284 432.11',
];
// Lo que dura cada animación (en el SCSS, lo mismo): la campana vibra y luego
// sale su globo; el trazo recorre el bocadillo y al apagarse sale el globo
export const BELL_RING_MS = 1200;
export const MESSAGES_RING_MS = 1800;
// Cómo entra el globo: desde cero si no había, o un salto si ya estaba
export type BadgeIntro = 'pop' | 'bump';
const RING_RESTART_MS = 50;
// Cada cuánto se mira si hay mensajes nuevos (el punto de la pestaña)
export const MESSAGES_REFRESH_MS = 30_000;
export const NOTIFICATIONS_REFRESH_MS = 15_000;
// El coche va entre Publicar y Tus viajes
// La cifra de una insignia: hasta 9, y luego «9+» para que quepa
export function badgeLabel(count: number): string {
  return count > 9 ? '9+' : String(count);
}

const LIVE_TAB_INDEX = 2;
// La pestaña En curso y las pantallas del viaje en curso (pasajero y
// conductor): estas cuelgan de Tus viajes, pero en la navegación se marca el
// coche, no Tus viajes
const LIVE_TRIP_URL = /^\/tabs\/(live(\?|$)|trips\/(ride|drive)\/)/;
// Ayuda, con su botón en la cabecera
const HELP_URL = /^\/tabs\/help(\/|\?|$)/;
// Los destinos de Mi perfil con subruta se alcanzan volviendo a la sección,
// no apilando de nuevo la ruta principal
const PROFILE_DETAIL_URL = /^\/tabs\/profile\/[^/?]+(?:[/?]|$)/;

// Qué lado guarda cada pestaña al entrar (y por dónde se abre la próxima vez)
const SIDES: readonly { path: string; mode: TravelMode }[] = [
  { path: '/tabs/search', mode: 'passenger' },
  { path: '/tabs/publish', mode: 'driver' },
];

// Layout del área con sesión: cinco destinos fijos (guía, «Navegación»):
// Buscar, Publicar, Tus viajes, Mensajes y Mi perfil. Lo de fuera de ion-tabs
// no se vuelve a montar al navegar: solo cambia el contenido de la pestaña.
// - Móvil: cabecera con el título de la pantalla (y la flecha de volver en las
//   pantallas de detalle) y la campana de Notificaciones; pestañas abajo. El logotipo y
//   el saludo se turnan (BrandGreeting).
// - Escritorio (≥ 768px): menú superior con el logotipo y el saludo, destinos
//   centrados y campana; debajo, la franja con el título, que baja con el
//   contenido (tabs-chrome.ts).
// Al entrar en Buscar o Publicar se guarda ese lado (activeMode, en el
// servidor): la próxima vez la app se abre ahí
@Component({
  selector: 'app-tabs',
  imports: [
    RouterLink,
    RouterLinkActive,
    NgTemplateOutlet,
    IonBreadcrumb,
    IonBreadcrumbs,
    IonButton,
    IonButtons,
    IonHeader,
    IonIcon,
    IonLabel,
    IonRouterLink,
    IonSpinner,
    IonTabBar,
    IonTabButton,
    IonTabs,
    IonTitle,
    IonToolbar,
    BrandGreeting,
    TranslocoPipe,
  ],
  templateUrl: './tabs.page.html',
  styleUrl: './tabs.page.scss',
})
export class TabsPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly appContext = inject(AppContextService);
  private readonly activeMode = inject(ActiveModeService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationsService);
  private readonly confirm = inject(ConfirmService);
  private readonly trips = inject(TripsService);
  private readonly navController = inject(NavController);
  private readonly chat = inject(ChatService);
  private readonly nextDeparture = inject(NextDepartureService);
  private readonly myTripsChanges = inject(MyTripsChangesService);
  protected readonly headingContent = inject(HeadingContentService);
  private readonly push = inject(PushNotificationsService);
  private readonly permissionPrompts = inject(PermissionPromptsService);
  private readonly welcomeTour = inject(WelcomeTourService);
  private readonly driverTracking = inject(DriverTrackingService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly backButton = inject(BackButtonPlugin);
  private readonly chrome = viewChild.required<ElementRef<HTMLElement>>('chrome');
  private readonly footer = viewChild.required<ElementRef<HTMLElement>>('footer');
  private readonly ionTabs = viewChild.required(IonTabs);
  private readonly tabsElement = viewChild.required('tabsEl', { read: ElementRef<HTMLElement> });
  private readonly history = inject(NavigationHistoryService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  // La cabecera propia de la pestaña que se ve, o null (saludo y logotipo)
  readonly heading = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => {
        // Solo dentro de las pestañas: esta pantalla sigue viva en la pila al
        // entrar al panel, y allí borraba la franja de Configuración al
        // cambiar de chip (?section=), que no vuelve a crear la pantalla
        const url = this.router.url;
        if (url.startsWith('/tabs/') && !url.startsWith('/tabs/messages/')) {
          this.headingContent.clear();
        }
        return findTabHeading(this.router.routerState.snapshot.root);
      }),
    ),
    { initialValue: findTabHeading(this.router.routerState.snapshot.root) },
  );

  readonly firstName = computed(() => this.auth.currentUser()?.firstName ?? '');
  // Los destinos, con el coche del viaje en curso en medio (LIVE_TAB_INDEX).
  // Mi perfil va en la cabecera, junto a Notificaciones
  readonly tabs: readonly Tab[] = [SEARCH_TAB, PUBLISH_TAB, TRIPS_TAB, MESSAGES_TAB];
  readonly liveTabIndex = LIVE_TAB_INDEX;
  readonly isOnLiveTrip = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => LIVE_TRIP_URL.test(this.router.url)),
    ),
    { initialValue: LIVE_TRIP_URL.test(this.router.url) },
  );
  readonly isOnHelp = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => HELP_URL.test(this.router.url)),
    ),
    { initialValue: HELP_URL.test(this.router.url) },
  );
  readonly isOnProfileDetail = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => PROFILE_DETAIL_URL.test(this.router.url)),
    ),
    { initialValue: PROFILE_DETAIL_URL.test(this.router.url) },
  );

  // El coche siempre sirve: con un viaje en curso se enciende y lo abre; si no,
  // enseña cuándo sale el próximo y lo abre; y sin viajes, explica para qué es
  // Al terminar, la pantalla del viaje sigue con la valoración: hasta salir de
  // ella, la pestaña sigue en «En curso» con ese viaje (no salta a «Inicio» ni
  // al próximo mientras aún se ve el que acaba de terminar)
  readonly liveTrip = linkedSignal<{ live: LiveTrip | null; isOnPage: boolean }, LiveTrip | null>({
    source: () => ({ live: this.chat.liveTrip(), isOnPage: this.isOnLiveTrip() }),
    computation: ({ live, isOnPage }, previous) =>
      live ?? (isOnPage ? (previous?.value ?? null) : null),
  });
  readonly nextTrip = computed(() => (this.liveTrip() ? null : this.nextDeparture.next()));
  // Al entrar, mientras se pregunta: un indicador de carga en su sitio, en vez
  // de «Inicio» que enseguida pasa a la hora o a «En curso»
  readonly liveTabPending = computed(
    () => !this.chat.liveTripKnown() || (this.liveTrip() === null && !this.nextDeparture.isKnown()),
  );
  // El texto de debajo: «En curso» con el viaje en marcha, «Hoy 07:40» con un
  // próximo; sin viajes, «Inicio» (es la pantalla de entrada; «En curso» sin
  // viaje confundía)
  readonly liveTabText = computed(() => {
    this.language.currentLanguage();
    if (this.liveTabPending()) {
      return '';
    }
    const next = this.nextTrip();
    if (next) {
      return shortDeparture(next.departureAt);
    }
    return this.transloco.translate(this.liveTrip() ? 'common.nav.liveTrip' : 'common.nav.home');
  });
  readonly liveTabLabel = computed(() => {
    this.language.currentLanguage();
    if (this.liveTabPending()) {
      return this.transloco.translate('common.nav.liveTripLoading');
    }
    const next = this.nextTrip();
    if (next) {
      return this.transloco.translate('common.nav.nextTripOpen', {
        when: shortDeparture(next.departureAt),
      });
    }
    return this.transloco.translate(
      this.liveTrip() ? 'common.nav.liveTripOpen' : 'common.nav.liveTripNone',
    );
  });

  // Notificaciones sin leer: la campana se sincroniza al navegar, al volver y
  // cada 15 segundos mientras la aplicación está visible.
  readonly unreadCount = this.notifications.unreadCount;
  readonly unreadCountLabel = computed(() => badgeLabel(this.unreadCount()));
  readonly bellRing = signal<BadgeIntro | null>(null);
  readonly bellLabel = computed(() => {
    this.language.currentLanguage();
    const count = this.unreadCount();
    if (count <= 0) {
      return this.transloco.translate('common.nav.notifications');
    }
    const key =
      count === 1
        ? 'common.nav.notificationsWithCount.one'
        : 'common.nav.notificationsWithCount.other';
    return this.transloco.translate(key, { count });
  });

  // Mensajes nuevos: en la pestaña Mensajes, cuántas conversaciones tienen
  // algo sin leer, con la misma insignia que la campana (un punto pasaba
  // desapercibido). Al entrar, en cada navegación y cada 30 s
  readonly unreadMessages = this.chat.unreadConversationCount;
  readonly unreadMessagesLabel = computed(() => badgeLabel(this.unreadMessages()));
  readonly messagesRing = signal<BadgeIntro | null>(null);
  protected readonly messagesTracePaths = MESSAGES_TRACE_PATHS;

  constructor() {
    keepChromeInActivePage({
      chrome: this.chrome,
      tabs: this.ionTabs,
      tabsElement: this.tabsElement,
      footer: this.footer,
      destroyRef: this.destroyRef,
    });
    // Empezar o terminar un viaje cambia el que está en curso: al momento,
    // sin esperar al siguiente sondeo (el próximo ya lo pide su servicio)
    effect(() => {
      if (this.myTripsChanges.version() > 0) {
        untracked(() => void this.chat.refreshLiveTrip());
      }
    });
    // El botón atrás del sistema (Android) pregunta también a las pestañas
    afterNextRender(() => this.backButton.trackOutlet(this.ionTabs().outlet, this.destroyRef));
    let previousVersion = this.notifications.arrivalVersion();
    let previousUnread = this.notifications.unreadCount();
    effect(() => {
      const version = this.notifications.arrivalVersion();
      const unread = this.notifications.unreadCount();
      if (version > previousVersion) {
        // Un aviso nuevo suele ser un cambio hecho por otro (una plaza
        // aceptada, un viaje cancelado o empezado): los viajes, al día
        untracked(() => this.myTripsChanges.notify());
        this.ring(this.bellRing, previousUnread > 0, BELL_RING_MS);
      }
      previousVersion = version;
      previousUnread = unread;
    });
    let previousChatVersion = this.chat.arrivalVersion();
    let previousChatUnread = this.chat.unreadConversationCount();
    effect(() => {
      const version = this.chat.arrivalVersion();
      const unread = this.chat.unreadConversationCount();
      if (version > previousChatVersion) {
        this.ring(this.messagesRing, previousChatUnread > 0, MESSAGES_RING_MS);
      }
      previousChatVersion = version;
      previousChatUnread = unread;
    });
  }

  // Arranca la animación de llegada (de nuevo si ya estaba en marcha) y la
  // quita al acabar
  private readonly ringTimers = new Map<WritableSignal<BadgeIntro | null>, number>();
  private ring(state: WritableSignal<BadgeIntro | null>, hadBadge: boolean, ms: number): void {
    clearTimeout(this.ringTimers.get(state));
    state.set(null);
    // Un momento sin la clase, para que la animación vuelva a empezar
    window.setTimeout(() => {
      state.set(hadBadge ? 'bump' : 'pop');
      this.ringTimers.set(
        state,
        window.setTimeout(() => state.set(null), ms),
      );
    }, RING_RESTART_MS);
  }

  protected readonly backIcon = arrowBackOutline;
  protected readonly bellIcon = notificationsOutline;
  protected readonly logoutIcon = logOutOutline;
  protected readonly profileIcon = personOutline;
  protected readonly helpIcon = helpCircleOutline;
  // Sin viajes, «Inicio» con la casa, como una pestaña más; con un viaje
  // próximo o en marcha, el coche en su círculo
  readonly isHome = computed(() => !this.liveTrip() && !this.nextTrip());
  readonly liveTabIcon = computed(() => (this.isHome() ? homeOutline : carSportOutline));

  // Con un viaje en curso, directo a su mapa (un toque, con el coche en
  // marcha); si no, la pestaña En curso, con el próximo o para qué sirve
  async handleLiveTab(): Promise<void> {
    if (this.liveTrip()) {
      await this.openLiveTrip();
    } else {
      await this.router.navigateByUrl(LIVE_PATH);
    }
  }

  // El conductor, a su viaje en curso; el pasajero, a su pantalla En curso
  // (con el mapa en vivo), que se busca al pulsar
  private async openLiveTrip(): Promise<void> {
    const live = this.liveTrip();
    if (!live) {
      return;
    }
    if (live.myRole === 'driver') {
      await this.router.navigateByUrl(`/tabs/trips/drive/${live.tripId}`);
      return;
    }
    const request = await this.findLiveRequest(live.tripId);
    await this.router.navigateByUrl(request ? `/tabs/trips/ride/${request.id}` : '/tabs/trips');
  }

  // Su plaza en el viaje en curso: en «Próximos» o, si ya se bajó, en
  // «Anteriores» (la primera página de cada una: van por la salida). Si la API
  // falla, null y se abre Tus viajes
  private async findLiveRequest(tripId: string): Promise<SeatRequest | null> {
    for (const tab of ['upcoming', 'past'] as const) {
      let items: TripEntryResponse[];
      try {
        ({ items } = await this.trips.listMyTripEntries(tab, 0));
      } catch (error) {
        if (error instanceof ApiError) {
          return null;
        }
        throw error;
      }
      const found = items.find(
        (entry) =>
          entry.role === 'passenger' &&
          entry.request.trip.id === tripId &&
          (entry.request.status === 'accepted' || entry.request.status === 'completed'),
      );
      if (found?.role === 'passenger') {
        return found.request;
      }
    }
    return null;
  }

  // La flecha de volver, como el gesto de deslizar del iPhone: a la pantalla
  // de debajo en la pila de la pestaña (del detalle de un viaje, a Tus
  // viajes, aunque se abriera desde el chat). Si la pestaña no tiene ninguna
  // debajo (se abrió desde otra o desde un enlace), a la anterior de la app
  // o, si tampoco la hay, a la sección de la ruta
  handleBack(fallbackUrl: string): void {
    const outlet = this.ionTabs().outlet as IonRouterOutlet | undefined;
    if (outlet?.canGoBack()) {
      void outlet.pop();
      return;
    }
    this.history.back(fallbackUrl);
  }

  handleSkipToContent(): void {
    focusPageContent(this.chrome().nativeElement);
  }

  // Salir: siempre con la misma confirmación que en Mi perfil
  async handleLogout(): Promise<void> {
    if (!(await confirmLogout(this.confirm))) {
      return;
    }
    await this.auth.logout();
    await this.navController.navigateRoot(WELCOME_PATH);
  }
  protected readonly githubIcon = logoGithub;
  protected readonly linkedinIcon = logoLinkedin;
  protected readonly year = new Date().getFullYear();

  ngOnInit(): void {
    void this.appContext.remember('app');
    this.countUnread();
    const chatTimer = setInterval(() => {
      if (this.auth.isLoggedIn() && !document.hidden) {
        void this.chat.refreshUnread();
        void this.chat.refreshLiveTrip();
      }
    }, MESSAGES_REFRESH_MS);
    const notificationsTimer = setInterval(() => {
      if (this.auth.isLoggedIn() && !document.hidden) void this.notifications.refreshUnread();
    }, NOTIFICATIONS_REFRESH_MS);
    this.destroyRef.onDestroy(() => clearInterval(chatTimer));
    this.destroyRef.onDestroy(() => clearInterval(notificationsTimer));
    const onVisibilityChange = (): void => {
      if (!document.hidden && this.auth.isLoggedIn()) this.countUnread();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    this.destroyRef.onDestroy(() =>
      document.removeEventListener('visibilitychange', onVisibilityChange),
    );
    // Push: el estado de este navegador y abrir la pantalla al pulsar una
    this.push.onOpen((target) => {
      void openNotificationTarget(
        { router: this.router, auth: this.auth, activeMode: this.activeMode },
        target,
      );
    });
    void this.startPush();
    // Un viaje en curso sigue compartiendo la posición al volver a la app
    void this.driverTracking.resume();
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.countUnread();
        void this.rememberSide();
      });
  }

  // Solo con la sesión abierta: al cerrarla (o caducar) también se navega, y
  // sin token la API respondería 401
  // Con el estado de este dispositivo ya leído, el recorrido de bienvenida y,
  // al cerrarlo, los permisos de la primera vez
  private async startPush(): Promise<void> {
    await this.push.start();
    await bestEffort(this.welcomeTour.offerOnEntry(), undefined);
    // Ofrecerlo es opcional: si el dispositivo falla, se ofrece otro día
    await bestEffort(this.permissionPrompts.offerOnEntry(), undefined);
  }

  private countUnread(): void {
    if (this.auth.isLoggedIn()) {
      void this.notifications.refreshUnread();
      void this.chat.refreshUnread();
      void this.chat.refreshLiveTrip();
      this.nextDeparture.refresh();
    }
  }

  // Buscar → pasajero, Publicar → conductor (si ya lo es: sin coche aún no).
  // Solo si cambia; si falla, no pasa nada: es solo la pestaña de entrada
  private async rememberSide(): Promise<void> {
    const url = this.router.url;
    const side = SIDES.find(({ path }) => url.startsWith(path))?.mode ?? null;
    if (side === null || side === this.activeMode.mode() || !this.auth.hasProfile(side)) {
      return;
    }
    await this.activeMode.setMode(side).catch(rethrowUnlessApiError);
  }
}
