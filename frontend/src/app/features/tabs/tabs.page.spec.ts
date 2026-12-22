import { setAppLocale } from '../../core/i18n/app-locale';
import { Component, signal, TemplateRef, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { IonTabs, NavController, provideIonicAngular } from '@ionic/angular';
import { By } from '@angular/platform-browser';
import { NavigationHistoryService } from '../../core/services/ui/navigation-history.service';
import { TranslocoService } from '@jsverse/transloco';
import { carSportOutline, homeOutline } from 'ionicons/icons';
import { vi } from 'vitest';
import { Profile, User } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth/auth.service';
import { ConfirmService } from '../../core/services/ui/confirm.service';
import { HeadingContentService } from '../../core/services/ui/heading-content.service';
import { provideTranslocoTestingSupport } from '../../core/i18n/testing-transloco';
import { LanguageService } from '../../core/services/ui/language.service';
import { DriverTrackingService } from '../../core/services/drivers/driver-tracking.service';
import { ChatService, LiveTrip } from '../../core/services/chat/chat.service';
import { ApiError } from '../../core/models/api-error.model';
import { TripsService } from '../../core/services/trips/trips.service';
import { PushNotificationsService } from '../../core/services/push/push-notifications.service';
import { NotificationsService } from '../../core/services/notifications/notifications.service';
import { ActiveModeService, TravelMode } from '../../core/services/users/active-mode.service';
import { TabHeading } from '../../core/models/tab-heading.model';
import { PermissionPromptsService } from '../../core/services/push/permission-prompts.service';
import { WelcomeTourService } from '../../core/services/ui/welcome-tour.service';
import { NextDeparture, NextDepartureService } from './next-departure.service';
import { MyTripsChangesService } from '../../core/services/trips/my-trips-changes.service';
import { BELL_RING_MS, MESSAGES_REFRESH_MS, MESSAGES_RING_MS, TabsPage } from './tabs.page';

@Component({ template: '' })
class BlankPage {}

const HEADING: TabHeading = { title: 'Buscar viaje', subtitle: 'Viajes' };

const TABS_EN = {
  common: {
    greeting: 'Hello, {{ name }}!',
    nav: {
      mainAria: 'Main navigation',
      search: 'Search',
      publish: 'Publish',
      trips: 'Your trips',
      messages: 'Messages',
      profile: 'My profile',
      logout: 'Log out',
      logoutShort: 'Log out',
      newMessages: '(new messages)',
      notifications: 'Notifications',
      notificationsWithCount: {
        one: 'Notifications, 1 unread',
        other: 'Notifications, {{ count }} unread',
      },
    },
    footer: {
      rights: '© {{ year }} Carpooling UAL. All rights reserved.',
      githubAria: 'Author GitHub',
      linkedinAria: 'Author LinkedIn',
      developedBy: 'Developed by Alex Taquila',
    },
  },
};

describe('TabsPage', () => {
  afterEach(() => setAppLocale('es'));

  const mode = signal<TravelMode | null>('passenger');
  const profiles = signal<Profile[]>(['passenger', 'driver']);
  const loggedIn = signal(true);
  const setMode = vi.fn().mockResolvedValue(undefined);
  const ask = vi.fn();
  const logout = vi.fn().mockResolvedValue(undefined);
  const unread = signal(0);
  const arrivalVersion = signal(0);
  const refreshUnread = vi.fn().mockResolvedValue(undefined);
  const unreadMessages = signal(0);
  const messagesArrivalVersion = signal(0);
  const refreshUnreadMessages = vi.fn().mockResolvedValue(undefined);
  const liveTrip = signal<LiveTrip | null>(null);
  const refreshLiveTrip = vi.fn().mockResolvedValue(undefined);
  const liveTripKnown = signal(true);
  const nextDeparture = signal<NextDeparture | null>(null);
  const nextDepartureKnown = signal(true);
  const refreshNextDeparture = vi.fn().mockResolvedValue(undefined);
  const listMyTripEntries = vi.fn();
  const resume = vi.fn().mockResolvedValue(undefined);
  // Las ventanas de la primera vez: el recorrido y, al cerrarlo, los permisos
  const offerTour = vi.fn().mockResolvedValue(undefined);
  const offerPermissions = vi.fn().mockResolvedValue(undefined);
  let fixture: ComponentFixture<TabsPage>;

  function render(): TabsPage {
    TestBed.configureTestingModule({
      imports: [TabsPage],
      providers: [
        provideIonicAngular(),
        provideRouter([
          { path: 'tabs/search', component: BlankPage, data: { heading: HEADING } },
          {
            path: 'tabs/search/results',
            component: BlankPage,
            data: { heading: { title: 'Tu búsqueda', backHref: '/tabs/search' } },
          },
          { path: 'tabs/publish', component: BlankPage },
          {
            path: 'tabs/trips',
            component: BlankPage,
            data: { heading: { ...HEADING, scrollsWithContent: true } },
          },
          { path: 'tabs/trips/ride/:id', component: BlankPage },
          { path: 'tabs/trips/drive/:id', component: BlankPage },
          { path: 'tabs/profile', component: BlankPage },
          { path: 'tabs/help', component: BlankPage },
          { path: 'admin/settings', component: BlankPage },
        ]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ firstName: 'Mario', lastName: 'Pérez' } as User),
            hasProfile: (profile: Profile) => profiles().includes(profile),
            isLoggedIn: () => loggedIn(),
            logout,
          },
        },
        { provide: ConfirmService, useValue: { ask } },
        { provide: ActiveModeService, useValue: { mode, setMode } },
        {
          provide: NotificationsService,
          useValue: { unreadCount: unread, arrivalVersion, refreshUnread },
        },
        {
          provide: PushNotificationsService,
          useValue: { onOpen: vi.fn(), start: vi.fn().mockResolvedValue(undefined) },
        },
        {
          provide: ChatService,
          useValue: {
            unreadConversationCount: unreadMessages,
            arrivalVersion: messagesArrivalVersion,
            refreshUnread: refreshUnreadMessages,
            liveTrip,
            liveTripKnown,
            refreshLiveTrip,
          },
        },
        {
          provide: TripsService,
          useValue: { listMyTripEntries },
        },
        {
          provide: NextDepartureService,
          useValue: {
            next: nextDeparture,
            isKnown: nextDepartureKnown,
            refresh: refreshNextDeparture,
          },
        },
        { provide: DriverTrackingService, useValue: { resume } },
        {
          provide: PermissionPromptsService,
          useValue: { offerOnEntry: offerPermissions },
        },
        { provide: WelcomeTourService, useValue: { offerOnEntry: offerTour } },
        provideTranslocoTestingSupport({ en: TABS_EN }),
      ],
    });
    fixture = TestBed.createComponent(TabsPage);
    TestBed.inject(TranslocoService).setActiveLang('es');
    TestBed.inject(LanguageService).setLanguage('es');
    const page = fixture.componentInstance;
    page.ngOnInit();
    return page;
  }

  beforeEach(() => {
    localStorage.clear();
    mode.set('passenger');
    profiles.set(['passenger', 'driver']);
    loggedIn.set(true);
    unread.set(0);
    arrivalVersion.set(0);
    refreshUnread.mockClear();
    unreadMessages.set(0);
    messagesArrivalVersion.set(0);
    refreshUnreadMessages.mockClear();
    liveTrip.set(null);
    liveTripKnown.set(true);
    nextDeparture.set(null);
    nextDepartureKnown.set(true);
    refreshNextDeparture.mockClear();
    setMode.mockClear();
  });

  it('resumes sharing the position of a trip in progress', () => {
    resume.mockClear();
    render();

    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('shows the welcome tour on entry, before offering the permissions', async () => {
    let closeTour = (): void => undefined;
    offerTour.mockReset().mockReturnValue(
      new Promise<void>((resolve) => {
        closeTour = resolve;
      }),
    );
    offerPermissions.mockClear();
    render();
    await vi.waitFor(() => expect(offerTour).toHaveBeenCalled());
    await Promise.resolve();

    // Con el recorrido abierto, los permisos esperan
    expect(offerPermissions).not.toHaveBeenCalled();
    closeTour();
    await vi.waitFor(() => expect(offerPermissions).toHaveBeenCalled());
    offerTour.mockResolvedValue(undefined);
  });

  it('has four destinations with the live trip car in the middle', () => {
    const page = render();
    // Mi perfil va en la cabecera
    expect(page.tabs.map(({ labelKey }) => labelKey)).toEqual([
      'common.nav.search',
      'common.nav.publish',
      'common.nav.trips',
      'common.nav.messages',
    ]);
    fixture.detectChanges();
    const links = Array.from(
      fixture.nativeElement.querySelectorAll('.top-nav__link'),
      (el: HTMLElement) => el.textContent?.trim(),
    );
    // Sin viajes, el destino del centro es «Inicio»
    expect(links).toEqual(['Buscar', 'Publicar', 'Inicio', 'Tus viajes', 'Mensajes']);
  });

  it('gives the car of the tab bar the role its tablist requires', () => {
    render();
    fixture.detectChanges();
    const car = fixture.nativeElement.querySelector('.live-tab--bar') as HTMLButtonElement;

    expect(car.getAttribute('role')).toBe('tab');
    expect(car.getAttribute('aria-selected')).toBe('false');
  });

  it('shows Inicio with the house without trips, and opens the Inicio screen', async () => {
    const page = render();
    fixture.detectChanges();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    expect(page.isHome()).toBe(true);
    expect(page.liveTabIcon()).toBe(homeOutline);
    expect(page.liveTabText()).toBe('Inicio');
    expect(page.liveTabLabel()).toBe('Inicio, aún no tienes viajes confirmados');
    expect(fixture.nativeElement.querySelectorAll('.live-tab--home')).toHaveLength(2);
    await page.handleLiveTab();
    expect(navigate).toHaveBeenLastCalledWith('/tabs/live');
  });

  // Al entrar, hasta saber si hay viaje en curso y cuál es el próximo: ni
  // «Inicio» ni la hora, el indicador de carga
  it('shows a spinner in the car tab until it knows what to show', () => {
    liveTripKnown.set(false);
    const page = render();
    fixture.detectChanges();

    expect(page.liveTabPending()).toBe(true);
    expect(page.liveTabText()).toBe('');
    expect(page.liveTabLabel()).toBe('Cargando tu viaje');
    const cars = fixture.nativeElement.querySelectorAll('.live-tab');
    expect(fixture.nativeElement.querySelectorAll('.live-tab ion-spinner')).toHaveLength(2);
    expect(cars[0].getAttribute('aria-busy')).toBe('true');

    // Sabe que no hay en curso, pero aún no cuál es el próximo
    liveTripKnown.set(true);
    nextDepartureKnown.set(false);
    expect(page.liveTabPending()).toBe(true);
    // Con un viaje en curso, el próximo no hace falta
    liveTrip.set({ tripId: 't1', myRole: 'driver' });
    expect(page.liveTabPending()).toBe(false);
    expect(page.liveTabText()).toBe('En curso');
    nextDepartureKnown.set(true);
    liveTrip.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.live-tab ion-spinner')).toBeNull();
  });

  it('shows when the next trip leaves and opens it, unless one is in progress', async () => {
    const page = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const today = new Date();
    today.setHours(7, 40, 0, 0);
    nextDeparture.set({ departureAt: today.toISOString(), link: '/tabs/trips/published/t9' });
    fixture.detectChanges();

    expect(refreshNextDeparture).toHaveBeenCalled();
    const texts = [...fixture.nativeElement.querySelectorAll('.live-tab--next')].map(
      (car: HTMLElement) => car.textContent?.trim(),
    );
    expect(texts).toEqual(['Hoy 07:40', 'Hoy 07:40']);
    expect(page.liveTabLabel()).toBe('Hoy 07:40, abrir tu próximo viaje');
    expect(page.liveTabIcon()).toBe(carSportOutline);
    // A Inicio, donde está la tarjeta del próximo viaje
    await page.handleLiveTab();
    expect(navigate).toHaveBeenLastCalledWith('/tabs/live');

    liveTrip.set({ tripId: 't1', myRole: 'driver' });
    fixture.detectChanges();
    expect(page.liveTabText()).toBe('En curso');
    expect(fixture.nativeElement.querySelector('.live-tab--next')).toBeNull();
  });

  // Al terminar, su pantalla sigue con la valoración: la pestaña no salta a
  // «Inicio» hasta salir de ella
  it.each([
    ['the driver', '/tabs/trips/drive/t1'],
    ['the passenger', '/tabs/trips/ride/r1'],
  ])(
    'keeps the car tab on En curso after the trip ends while %s is still on it',
    async (_who, url) => {
      const page = render();
      const router = TestBed.inject(Router);
      liveTrip.set({ tripId: 't1', myRole: 'driver' });
      await router.navigateByUrl(url);
      expect(page.liveTabText()).toBe('En curso');

      liveTrip.set(null);
      expect(page.liveTabText()).toBe('En curso');
      expect(page.liveTrip()).toEqual({ tripId: 't1', myRole: 'driver' });

      await router.navigateByUrl('/tabs/trips');
      expect(page.liveTrip()).toBeNull();
      expect(page.liveTabText()).toBe('Inicio');
    },
  );

  it('does not hold a trip that ends while on another screen', async () => {
    const page = render();
    await TestBed.inject(Router).navigateByUrl('/tabs/trips');
    liveTrip.set({ tripId: 't1', myRole: 'driver' });
    expect(page.liveTabText()).toBe('En curso');

    liveTrip.set(null);
    expect(page.liveTabText()).toBe('Inicio');
  });

  // Empezar o terminar un viaje cambia el que está en curso: no espera al sondeo
  it('asks for the trip in progress as soon as the user changes their trips', () => {
    render();
    TestBed.tick();
    refreshLiveTrip.mockClear();

    TestBed.inject(MyTripsChangesService).notify();
    TestBed.tick();

    expect(refreshLiveTrip).toHaveBeenCalledTimes(1);
  });

  // Un aviso nuevo suele ser un cambio de otro (una plaza aceptada, un viaje
  // cancelado): las pantallas de viajes se ponen al día
  it('tells that the trips changed when a new notice arrives, not on the first value', () => {
    vi.useFakeTimers();
    try {
      render();
      TestBed.tick();
      const version = TestBed.inject(MyTripsChangesService).version;
      expect(version()).toBe(0);

      arrivalVersion.set(1);
      TestBed.tick();
      expect(version()).toBe(1);

      // Sin avisos nuevos, nada
      TestBed.tick();
      expect(version()).toBe(1);
      vi.advanceTimersByTime(900);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the trip in progress: the driver, the trip; the passenger, the seat', async () => {
    const page = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    liveTrip.set({ tripId: 't1', myRole: 'driver' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.live-tab--on')).not.toBeNull();
    expect(page.liveTabLabel()).toBe('Abrir el viaje en curso');
    await page.handleLiveTab();
    expect(navigate).toHaveBeenLastCalledWith('/tabs/trips/drive/t1');

    liveTrip.set({ tripId: 't1', myRole: 'passenger' });
    // En «Próximos»: su plaza aceptada (no la que canceló)
    listMyTripEntries.mockResolvedValueOnce({
      items: [
        { role: 'passenger', request: { id: 'r0', trip: { id: 't1' }, status: 'cancelled' } },
        { role: 'passenger', request: { id: 'r1', trip: { id: 't1' }, status: 'accepted' } },
      ],
      total: 2,
    });
    await page.handleLiveTab();
    expect(listMyTripEntries).toHaveBeenLastCalledWith('upcoming', 0);
    expect(navigate).toHaveBeenLastCalledWith('/tabs/trips/ride/r1');

    // Ya se bajó: su plaza está en «Anteriores»
    listMyTripEntries.mockResolvedValueOnce({ items: [], total: 0 }).mockResolvedValueOnce({
      items: [
        { role: 'passenger', request: { id: 'r2', trip: { id: 't1' }, status: 'completed' } },
      ],
      total: 1,
    });
    await page.handleLiveTab();
    expect(listMyTripEntries).toHaveBeenLastCalledWith('past', 0);
    expect(navigate).toHaveBeenLastCalledWith('/tabs/trips/ride/r2');

    // Sin su plaza en ninguna, o si la API falla: Tus viajes
    listMyTripEntries
      .mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValueOnce({ items: [], total: 0 });
    await page.handleLiveTab();
    expect(navigate).toHaveBeenLastCalledWith('/tabs/trips');

    listMyTripEntries.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 0));
    await page.handleLiveTab();
    expect(navigate).toHaveBeenLastCalledWith('/tabs/trips');
  });

  it('translates the navigation and labels into English when the language switches', async () => {
    const page = render();
    const languageService = TestBed.inject(LanguageService);
    languageService.setLanguage('en');
    fixture.detectChanges();
    await fixture.whenStable();

    const links = Array.from(
      fixture.nativeElement.querySelectorAll('a.top-nav__link'),
      (el: HTMLElement) => el.childNodes[0].textContent?.trim(),
    );
    expect(links).toEqual(['Search', 'Publish', 'Your trips', 'Messages']);

    expect(page.bellLabel()).toBe('Notifications');
    unread.set(1);
    expect(page.bellLabel()).toBe('Notifications, 1 unread');
    unread.set(5);
    expect(page.bellLabel()).toBe('Notifications, 5 unread');
  });

  it('counts the unread notifications when it opens and on each navigation', async () => {
    const page = render();
    expect(refreshUnread).toHaveBeenCalledTimes(1);

    await TestBed.inject(Router).navigateByUrl('/tabs/profile');

    expect(refreshUnread).toHaveBeenCalledTimes(2);
    expect(page.bellLabel()).toBe('Notificaciones');
    unread.set(12);
    expect(page.bellLabel()).toBe('Notificaciones, 12 sin leer');
  });

  it('marks Help, not My profile, when Help is open', async () => {
    const page = render();
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/tabs/help');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.isOnHelp()).toBe(true);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.profile-button.header-action--active')).toBeNull();
    expect(root.querySelector('.help-button.header-action--active')).not.toBeNull();

    await router.navigateByUrl('/tabs/profile');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.isOnHelp()).toBe(false);
    expect(root.querySelector('.profile-button.header-action--active')).not.toBeNull();
  });

  it('shows the unread total in a compact badge', async () => {
    render();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.bell-button__badge')).toBeNull();

    unread.set(2);
    fixture.detectChanges();
    await fixture.whenStable();

    const bell = fixture.nativeElement.querySelector('.bell-button');
    expect(bell?.getAttribute('aria-label')).toBe('Notificaciones, 2 sin leer');
    expect(bell?.querySelector('.bell-button__badge')?.textContent?.trim()).toBe('2');
    expect(bell?.querySelector('ion-badge')).toBeNull();
  });

  it('marks the Messages tab with how many conversations have new messages', async () => {
    vi.useFakeTimers();
    try {
      render();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.tab-badge, .tab-badge--icon')).toBeNull();
      expect(refreshUnreadMessages).toHaveBeenCalled();

      unreadMessages.set(12);
      fixture.detectChanges();
      const badges = [...fixture.nativeElement.querySelectorAll('.tab-badge, .tab-badge--icon')];
      expect(badges.map((badge) => badge.textContent?.trim())).toEqual(['9+', '9+']);
      expect(fixture.nativeElement.textContent).toContain('(mensajes nuevos)');

      // Cada 30 s se vuelve a mirar, solo con la sesión abierta
      const calls = refreshUnreadMessages.mock.calls.length;
      await vi.advanceTimersByTimeAsync(MESSAGES_REFRESH_MS);
      expect(refreshUnreadMessages.mock.calls.length).toBeGreaterThan(calls);
      loggedIn.set(false);
      const callsLoggedOut = refreshUnreadMessages.mock.calls.length;
      await vi.advanceTimersByTimeAsync(MESSAGES_REFRESH_MS);
      expect(refreshUnreadMessages).toHaveBeenCalledTimes(callsLoggedOut);
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });

  // Animaciones de llegada: la clase se pone tras RING_RESTART_MS (50 ms, para
  // que la animación pueda volver a empezar) y se quita al acabar
  describe('arrival animations', () => {
    const RING_RESTART_MS = 50;
    const query = (selector: string): HTMLElement | null =>
      fixture.nativeElement.querySelector(selector);

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
      fixture.destroy();
      vi.useRealTimers();
    });

    function arrive(
      count: WritableSignal<number>,
      version: WritableSignal<number>,
      unreadAfter: number,
    ): void {
      count.set(unreadAfter);
      version.update((value) => value + 1);
      TestBed.tick();
      vi.advanceTimersByTime(RING_RESTART_MS);
      fixture.detectChanges();
    }

    it('rings the bell and pops its badge when a notice arrives without one', () => {
      render();
      fixture.detectChanges();

      arrive(unread, arrivalVersion, 1);

      expect(query('.bell-button')?.classList).toContain('bell-button--ring');
      expect(query('.bell-button__badge')?.classList).toContain('count-badge--pop');

      vi.advanceTimersByTime(BELL_RING_MS);
      fixture.detectChanges();
      expect(query('.bell-button')?.classList).not.toContain('bell-button--ring');
      expect(query('.bell-button__badge')?.classList).not.toContain('count-badge--pop');
    });

    it('bumps the badge when there was one already', () => {
      unread.set(2);
      render();
      fixture.detectChanges();

      arrive(unread, arrivalVersion, 3);

      expect(query('.bell-button')?.classList).toContain('bell-button--ring');
      expect(query('.bell-button__badge')?.classList).toContain('count-badge--bump');
      expect(query('.bell-button__badge')?.classList).not.toContain('count-badge--pop');
    });

    it('traces the Messages icon on mobile and pops its badge when a message arrives', () => {
      render();
      fixture.detectChanges();
      expect(query('svg.messages-trace')).toBeNull();

      arrive(unreadMessages, messagesArrivalVersion, 1);

      expect(query('svg.messages-trace')).not.toBeNull();
      expect(query('.tab-badge--icon')?.classList).toContain('count-badge--pop');

      vi.advanceTimersByTime(MESSAGES_RING_MS);
      fixture.detectChanges();
      expect(query('svg.messages-trace')).toBeNull();
      expect(query('.tab-badge--icon')?.classList).not.toContain('count-badge--pop');
    });
  });

  it('does not count the notifications without a session (e.g. when logging out)', async () => {
    render();
    refreshUnread.mockClear();
    loggedIn.set(false);

    await TestBed.inject(Router).navigateByUrl('/tabs/profile');

    expect(refreshUnread).not.toHaveBeenCalled();
  });

  it('remembers the side when entering Buscar or Publicar, only if it changes', async () => {
    render();
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/tabs/search');
    expect(setMode).not.toHaveBeenCalled();

    await router.navigateByUrl('/tabs/publish');
    expect(setMode).toHaveBeenCalledWith('driver');
  });

  it('does not remember Publicar without a car yet (no driver profile)', async () => {
    profiles.set(['passenger']);
    render();

    await TestBed.inject(Router).navigateByUrl('/tabs/publish');

    expect(setMode).not.toHaveBeenCalled();
  });

  it('shows the heading of the tab', async () => {
    const page = render();

    await TestBed.inject(Router).navigateByUrl('/tabs/search');

    expect(page.heading()).toEqual(HEADING);
  });

  // Las listas largas llevan el título dentro del contenido (SectionHeading)
  it('hides the title strip on mobile for the long lists', async () => {
    render();
    const bar = () => fixture.nativeElement.querySelector('.greeting-bar') as HTMLElement;

    await TestBed.inject(Router).navigateByUrl('/tabs/search');
    fixture.detectChanges();
    expect(bar().classList).not.toContain('ion-hide-md-down');

    await TestBed.inject(Router).navigateByUrl('/tabs/trips');
    fixture.detectChanges();
    expect(bar().classList).toContain('ion-hide-md-down');
  });

  it('clears custom heading content when navigating to routes outside conversation detail', async () => {
    render();
    const headingService = TestBed.inject(HeadingContentService);
    const content = {} as TemplateRef<unknown>;
    headingService.show(content);
    expect(headingService.content()).toBe(content);

    await TestBed.inject(Router).navigateByUrl('/tabs/publish');
    await fixture.whenStable();
    expect(headingService.content()).toBeNull();
  });

  // Sigue viva en la pila al entrar al panel: allí no borra la franja del
  // panel al cambiar de sección con las pastillas (?section=)
  it('keeps the admin heading strip when a section chip changes the query', async () => {
    render();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/admin/settings?section=general');
    const headingService = TestBed.inject(HeadingContentService);
    const content = {} as TemplateRef<unknown>;
    headingService.show(content);

    await router.navigateByUrl('/admin/settings?section=delay');
    await fixture.whenStable();

    expect(headingService.content()).toBe(content);
    headingService.clear();
  });

  it('shows the bell and Mi perfil in the mobile header, but not in the details', async () => {
    render();
    const header = (): HTMLElement => fixture.nativeElement.querySelector('.app-header');

    await TestBed.inject(Router).navigateByUrl('/tabs/search');
    await fixture.whenStable();
    expect(header().querySelector('.bell-button')).not.toBeNull();
    expect(header().querySelector('.profile-button')).not.toBeNull();
    // Salir, en el móvil, solo en Mi perfil
    expect(header().querySelector('.logout-button')).toBeNull();

    await TestBed.inject(Router).navigateByUrl('/tabs/search/results');
    await fixture.whenStable();
    expect(header().querySelector('.back-button')).not.toBeNull();
    expect(header().querySelector('.bell-button')).toBeNull();
    expect(header().querySelector('.profile-button')).toBeNull();
  });

  // Volver, como el gesto del iPhone: primero la pila de la pestaña
  describe('the back arrow', () => {
    function outlet(canGoBack: boolean): { pop: ReturnType<typeof vi.fn> } {
      const tabs = fixture.debugElement.query(By.directive(IonTabs)).injector.get(IonTabs);
      const pop = vi.fn().mockResolvedValue(true);
      tabs.outlet = { canGoBack: () => canGoBack, pop } as unknown as IonTabs['outlet'];
      return { pop };
    }

    it('goes to the screen below in the tab, like the swipe back', () => {
      const page = render();
      const back = vi.spyOn(TestBed.inject(NavigationHistoryService), 'back');
      const { pop } = outlet(true);

      page.handleBack('/tabs/search');

      expect(pop).toHaveBeenCalled();
      expect(back).not.toHaveBeenCalled();
    });

    it('goes to the previous screen of the app when the tab has none below', () => {
      const page = render();
      const back = vi
        .spyOn(TestBed.inject(NavigationHistoryService), 'back')
        .mockImplementation(() => undefined);
      const { pop } = outlet(false);

      page.handleBack('/tabs/search');

      expect(pop).not.toHaveBeenCalled();
      expect(back).toHaveBeenCalledWith('/tabs/search');
    });
  });

  it('labels the desktop actions with text and keeps their accessible names', async () => {
    render();
    await TestBed.inject(Router).navigateByUrl('/tabs/search');
    await fixture.whenStable();
    const labels = [
      ...fixture.nativeElement.querySelectorAll('.top-nav .header-action__label'),
    ].map((label: Element) => label.textContent?.trim());

    expect(labels).toEqual(['Ayuda', 'Mi perfil', 'Notificaciones', 'Salir']);
  });

  // El Tab sigue el orden del HTML: tiene que ser el que se ve (WCAG 2.4.3)
  it('puts the skip link first and the header actions before the destinations', async () => {
    render();
    await TestBed.inject(Router).navigateByUrl('/tabs/search');
    await fixture.whenStable();

    const controls = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        '.top-nav__skip, .top-nav .header-action, .top-nav__link',
      ),
    ];
    const kinds = controls.map((control) =>
      ['top-nav__skip', 'header-action', 'top-nav__link'].find((name) =>
        control.classList.contains(name),
      ),
    );

    expect([...new Set(kinds)]).toEqual(['top-nav__skip', 'header-action', 'top-nav__link']);
    expect(kinds.lastIndexOf('header-action')).toBeLessThan(kinds.indexOf('top-nav__link'));
  });

  it('moves the focus to the title of the screen with the skip link', async () => {
    render();
    document.body.append(fixture.nativeElement);
    await TestBed.inject(Router).navigateByUrl('/tabs/search');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.top-nav__skip')?.click();

    expect(document.activeElement?.textContent?.trim()).toBe('Buscar viaje');
  });

  it('logs out only after confirming it', async () => {
    const page = render();
    const navigateRoot = vi
      .spyOn(TestBed.inject(NavController), 'navigateRoot')
      .mockResolvedValue(true);
    ask.mockResolvedValueOnce(false);

    await page.handleLogout();
    expect(logout).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce(true);
    await page.handleLogout();
    expect(logout).toHaveBeenCalled();
    expect(navigateRoot).toHaveBeenCalledWith('/auth/welcome');
  });

  it('has no button for the admin panel: it is in the profile', () => {
    profiles.set(['passenger', 'admin']);
    render();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.profile-button')).not.toBeNull();
    expect(root.textContent).not.toContain('Administración');
    expect(root.querySelectorAll('.app-header .header-action')).toHaveLength(3);
  });
});
