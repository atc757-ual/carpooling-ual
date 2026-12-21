import { provideAppTransloco } from '../../core/i18n/testing-transloco';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { Trip } from '../../core/models/driver.model';
import { AppNotification, NotificationType } from '../../core/models/notification.model';
import { AuthService } from '../../core/services/auth/auth.service';
import {
  NotificationsService,
  NOTIFICATIONS_PAGE_SIZE,
} from '../../core/services/notifications/notifications.service';
import { TripsService } from '../../core/services/trips/trips.service';
import { ToastService } from '../../core/services/ui/toast.service';
import { ActiveModeService, TravelMode } from '../../core/services/users/active-mode.service';
import { NotificationsPage } from './notifications.page';
import { ApiError, NETWORK_ERROR } from '../../core/models/api-error.model';

const TRIP: Trip = {
  id: 't1',
  code: 'VJ-0001',
  departureAt: '2099-01-15T06:40:00.000Z',
  offeredSeats: 3,
  availableSeats: 3,
  maxDetourMin: 10,
  pickupMode: 'on_route',
  maxDetourM: 500,
  stops: [],
  vehicleId: 'v1',
  status: 'published',
  origin: { type: 'Point', coordinates: [-2.6146, 36.7642] },
  destination: { type: 'Point', coordinates: [-2.4, 36.83] },
  originName: 'Roquetas de Mar',
  destinationName: 'Campus UAL · Parking P1 (Sur)',
  isLocationApproximate: false,
  vehicle: null,
  driver: {
    id: 'd1',
    name: 'Lucía Cortés',
    avatarKey: null,
    preferences: { conversation: null, music: null, smoking: null, pets: null },
    tripCount: 0,
    rating: null,
  },
};

function notification(
  id: string,
  type: NotificationType,
  isRead = false,
  requestId: string | null = null,
): AppNotification {
  return {
    id,
    type,
    trip: { id: 't1', href: '/api/trips/t1' },
    request: requestId ? { id: requestId, href: `/api/requests/${requestId}` } : null,
    incident: null,
    legalDocument: null,
    reviewerName: null,
    isRead,
    readAt: null,
    createdAt: new Date().toISOString(),
  };
}

describe('NotificationsPage', () => {
  let fixture: ComponentFixture<NotificationsPage>;
  let service: Record<string, ReturnType<typeof vi.fn>>;
  const unreadCount = signal(1);
  let getTrip: ReturnType<typeof vi.fn>;
  let setMode: ReturnType<typeof vi.fn>;
  const activeMode = signal<TravelMode | null>('passenger');
  let showError: ReturnType<typeof vi.fn>;

  async function render(
    list: () => Promise<AppNotification[]>,
    profiles: string[] = ['driver'],
  ): Promise<HTMLElement> {
    unreadCount.set(1);
    service = {
      list: vi.fn().mockImplementation(async () => {
        const items = await list();
        return { items, total: items.length };
      }),
      markRead: vi.fn().mockResolvedValue(undefined),
    };
    getTrip = vi.fn().mockResolvedValue(TRIP);
    setMode = vi.fn().mockResolvedValue(undefined);
    activeMode.set('passenger');
    showError = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [NotificationsPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: NotificationsService, useValue: { ...service, unreadCount } },
        { provide: TripsService, useValue: { getTrip } },
        {
          provide: AuthService,
          useValue: { hasProfile: (profile: string) => profiles.includes(profile) },
        },
        { provide: ActiveModeService, useValue: { setMode, mode: activeMode } },
        { provide: ToastService, useValue: { showError } },
      ],
    });
    fixture = TestBed.createComponent(NotificationsPage);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.isLoading()).toBe(false));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows each notification with its trip, asking once per trip', async () => {
    const root = await render(() =>
      Promise.resolve([
        notification('n1', 'request_received'),
        notification('n2', 'request_cancelled', true),
      ]),
    );

    expect(getTrip).toHaveBeenCalledTimes(1);
    expect(root.querySelectorAll('.notification')).toHaveLength(2);
    expect(root.querySelectorAll('.notification--unread')).toHaveLength(1);
    expect(root.textContent).toContain('Te han pedido plaza');
    // Solo el destino, no la ruta entera
    expect(root.querySelector('.notification__route')?.textContent?.trim()).toBe(
      'Hacia Campus UAL · Parking P1 (Sur)',
    );
    expect(root.textContent).not.toContain('Roquetas de Mar');
    expect(root.textContent).not.toContain('Tus notificaciones');
    expect(root.querySelector('.notification__tag')).toBeNull();
    expect(root.querySelector('.notification--unread.notification--travel')).not.toBeNull();
  });

  it('shows an icon and label for every notification filter', async () => {
    const root = await render(() => Promise.resolve([]));
    const chips = [...root.querySelectorAll('.notifications__filter-chip')];

    expect(chips).toHaveLength(5);
    for (const chip of chips) {
      expect(chip.querySelector('ion-icon')).not.toBeNull();
      expect(chip.querySelector('.notifications__chip-label')?.textContent?.trim()).not.toBe('');
    }
  });

  it('asks again for everything it showed when it comes back, not the first time', async () => {
    let items = [notification('n1', 'request_received')];
    const root = await render(() => Promise.resolve(items));
    const page = fixture.componentInstance;

    page.ionViewWillEnter();
    expect(service['list']).toHaveBeenCalledTimes(1);

    // Con «Ver más» se veían dos páginas, y llega un aviso nuevo mientras se
    // está en otra pantalla: se piden las dos desde el principio
    items = [notification('n2', 'request_cancelled'), ...items];
    page.offset.set(10);
    page.ionViewWillEnter();
    await vi.waitFor(() => expect(page.all()).toHaveLength(2));
    fixture.detectChanges();

    // Siempre en «Todas»: sin filtrar por leídos
    expect(service['list']).toHaveBeenLastCalledWith({
      offset: 0,
      limit: 20,
      category: undefined,
    });
    expect(page.offset()).toBe(10);
    expect(root.querySelectorAll('.notification')).toHaveLength(2);
  });

  it('asks again for the same page when it comes back on a desktop page', async () => {
    await render(() => Promise.resolve([notification('n1', 'request_received')]));
    const page = fixture.componentInstance;
    page.ionViewWillEnter();

    await page.handleOffset(NOTIFICATIONS_PAGE_SIZE);
    page.ionViewWillEnter();

    await vi.waitFor(() =>
      expect(service['list']).toHaveBeenLastCalledWith({
        offset: NOTIFICATIONS_PAGE_SIZE,
        category: undefined,
      }),
    );
    expect(page.offset()).toBe(NOTIFICATIONS_PAGE_SIZE);
  });

  it('asks for at most 100 when it comes back after many «Ver más»', async () => {
    await render(() => Promise.resolve([notification('n1', 'request_received')]));
    const page = fixture.componentInstance;
    page.ionViewWillEnter();

    page.offset.set(150);
    page.ionViewWillEnter();

    await vi.waitFor(() =>
      expect(service['list']).toHaveBeenLastCalledWith({
        offset: 0,
        limit: 100,
        category: undefined,
      }),
    );
    expect(page.offset()).toBe(90);
  });

  it('shows a minor change of a legal document and opens the document', async () => {
    const legal: AppNotification = {
      ...notification('n1', 'privacy_updated'),
      trip: null,
      legalDocument: { id: 'l1', href: '/api/legal-documents/privacy', version: '1.4' },
    };
    const root = await render(() =>
      Promise.resolve([legal, notification('n2', 'request_received', true)]),
    );
    const present = vi.fn().mockResolvedValue(undefined);
    const create = vi
      .spyOn(TestBed.inject(ModalController), 'create')
      .mockResolvedValue({ present } as unknown as HTMLIonModalElement);

    expect(getTrip).toHaveBeenCalledTimes(1);
    const [first] = root.querySelectorAll('.notification');
    expect(first.textContent).toContain('Hemos actualizado la Política de privacidad');
    // Con su número: dos avisos seguidos se distinguen
    expect(first.textContent).toContain('Versión 1.4');
    expect(first.textContent).toContain('Ábrelo para ver qué ha cambiado');

    await fixture.componentInstance.handleOpen(fixture.componentInstance.all()[0]);

    expect(service['markRead']).toHaveBeenCalledWith('n1');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ componentProps: { document: 'privacy' } }),
    );
    expect(present).toHaveBeenCalled();
    expect(TestBed.inject(Router).navigateByUrl).not.toHaveBeenCalled();
  });

  it('marks an unread one as read and opens the driver trip in its mode', async () => {
    await render(() => Promise.resolve([notification('n1', 'request_received')]));

    await fixture.componentInstance.handleOpen(fixture.componentInstance.all()[0]);

    expect(service['markRead']).toHaveBeenCalledWith('n1');
    expect(setMode).toHaveBeenCalledWith('driver');
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/tabs/trips/published/t1');
  });

  it('does not change the mode when it is already the one', async () => {
    await render(() => Promise.resolve([notification('n1', 'request_received', true)]));
    activeMode.set('driver');

    await fixture.componentInstance.handleOpen(fixture.componentInstance.all()[0]);

    expect(setMode).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/tabs/trips/published/t1');
  });

  it('opens my trips when a driver notification has no trip', async () => {
    await render(() =>
      Promise.resolve([{ ...notification('n1', 'request_received', true), trip: null }]),
    );
    activeMode.set('driver');

    await fixture.componentInstance.handleOpen(fixture.componentInstance.all()[0]);

    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/tabs/trips');
  });

  it('opens the passenger request detail from a request notification', async () => {
    await render(
      () => Promise.resolve([notification('n1', 'request_accepted', false, 'r1')]),
      ['passenger'],
    );

    await fixture.componentInstance.handleOpen(fixture.componentInstance.all()[0]);

    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/tabs/trips/requests/r1');
  });

  it('does not change the mode without that profile, nor open incidents', async () => {
    await render(
      () =>
        Promise.resolve([
          notification('n1', 'request_accepted', true),
          notification('n2', 'incident_reported', true),
        ]),
      ['driver'],
    );
    const [accepted, incident] = fixture.componentInstance.all();

    await fixture.componentInstance.handleOpen(accepted);
    expect(setMode).not.toHaveBeenCalled();
    expect(service['markRead']).not.toHaveBeenCalled();

    await fixture.componentInstance.handleOpen(incident);
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledTimes(1);
  });

  it('opens my report in Help and support from the notice of its progress', async () => {
    const root = await render(() =>
      Promise.resolve([
        {
          ...notification('n1', 'incident_in_review', true),
          incident: { id: 'i1', href: '/api/incidents/i1' },
        },
      ]),
    );
    expect(root.textContent).toContain('Estamos revisando tu reporte');

    await fixture.componentInstance.handleOpen(fixture.componentInstance.all()[0]);

    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/tabs/help?incident=i1');
  });

  it('tells an admin who is reviewing it and opens it in the panel', async () => {
    const root = await render(
      () =>
        Promise.resolve([
          {
            ...notification('n1', 'incident_reported', true),
            incident: { id: 'i1', href: '/api/incidents/i1' },
            reviewerName: 'Ana',
          },
        ]),
      ['admin'],
    );
    expect(root.querySelector('.notification__reviewer')?.textContent?.trim()).toBe(
      'Lo está revisando Ana',
    );

    await fixture.componentInstance.handleOpen(fixture.componentInstance.all()[0]);

    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/admin/incidents/i1');
  });

  it('shows the API error when it cannot mark them', async () => {
    await render(() => Promise.resolve([notification('n1', 'request_received')]));
    service['markRead'].mockRejectedValue(new Error('down'));

    await fixture.componentInstance.handleOpen(fixture.componentInstance.all()[0]);

    expect(showError).toHaveBeenCalledTimes(1);
  });

  it('says there are none according to the active filter', async () => {
    const root = await render(() => Promise.resolve([]));

    expect(root.textContent).toContain('Aún no tienes notificaciones');

    await fixture.componentInstance.handleFilter('unread');
    fixture.detectChanges();
    expect(root.textContent).toContain('No tienes notificaciones sin leer');

    await fixture.componentInstance.handleFilter('travel');
    fixture.detectChanges();
    expect(root.textContent).toContain('No tienes notificaciones en esta categoría');
  });

  // Entre dos categorías vacías, el spinner encogía la tarjeta y la
  // ilustración parecía saltar: se queda lo que se veía hasta la respuesta
  it('keeps what it showed while another filter loads, without the spinner', async () => {
    const root = await render(() => Promise.resolve([]));
    service['list'].mockImplementation(() => new Promise(() => undefined));

    void fixture.componentInstance.handleFilter('account');
    fixture.detectChanges();

    expect(fixture.componentInstance.isLoading()).toBe(true);
    expect(root.querySelector('app-loading-state')).toBeNull();
    expect(root.querySelector('app-empty-state')).not.toBeNull();
  });

  describe('the opening of the chosen filter', () => {
    let animate: ReturnType<typeof vi.fn>;

    // Elegido, 100px; los demás, 40px (jsdom no mide)
    function measureChips(): void {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        const width = this.classList.contains('notifications__filter-chip--selected') ? 100 : 40;
        return { width } as DOMRect;
      });
      animate = vi.fn();
      HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    }

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
    });

    it('grows the chosen chip and shrinks the one before, from their old widths', async () => {
      await render(() => Promise.resolve([]));
      measureChips();

      void fixture.componentInstance.handleFilter('unread');
      fixture.detectChanges();

      expect(animate).toHaveBeenCalledTimes(2);
      const widths = animate.mock.calls.map(([frames]) =>
        (frames as { width: string }[]).map(({ width }) => width),
      );
      expect(widths).toEqual(
        expect.arrayContaining([
          ['100px', '40px'],
          ['40px', '100px'],
        ]),
      );
    });

    it('does not move them when the system asks to reduce motion', async () => {
      await render(() => Promise.resolve([]));
      measureChips();
      vi.stubGlobal('matchMedia', () => ({ matches: true }));

      void fixture.componentInstance.handleFilter('unread');
      fixture.detectChanges();

      expect(animate).not.toHaveBeenCalled();
    });
  });

  // En la lista lateral del escritorio, el elegido solo se veía resaltado
  it('tells screen readers which side filter is chosen', async () => {
    const root = await render(() => Promise.resolve([]));
    const chosen = (): string[] =>
      [...root.querySelectorAll('.notifications__sidebar-item')]
        .filter((item) => item.textContent?.includes('elegido'))
        .map((item) => item.textContent?.replace(', elegido', '').trim() ?? '');

    expect(chosen()).toEqual(['Todas']);
    // Sin espacio antes de la coma: el lector decía «Todas , elegido»
    expect(root.querySelector('.notifications__sidebar-item--all')?.textContent?.trim()).toBe(
      'Todas, elegido',
    );

    await fixture.componentInstance.handleFilter('unread');
    fixture.detectChanges();
    expect(chosen()).toHaveLength(1);
    expect(chosen()[0]).toContain('Sin leer');
  });

  it('loads category filters and paginates the matching results', async () => {
    await render(() => Promise.resolve([]));
    service['list'].mockClear();
    service['list'].mockResolvedValue({ items: [], total: 25 });

    await fixture.componentInstance.handleSelectCategory('travel');
    expect(service['list']).toHaveBeenLastCalledWith({ offset: 0, category: 'travel' });
    expect(fixture.componentInstance.pageRange()).toEqual({
      from: 1,
      to: NOTIFICATIONS_PAGE_SIZE,
      total: 25,
    });
    expect(fixture.componentInstance.pageCount()).toBe(3);

    await fixture.componentInstance.handleNextPage();
    expect(service['list']).toHaveBeenLastCalledWith({
      offset: NOTIFICATIONS_PAGE_SIZE,
      category: 'travel',
    });
    expect(fixture.componentInstance.pageNumber()).toBe(2);

    await fixture.componentInstance.handlePreviousPage();
    expect(fixture.componentInstance.offset()).toBe(0);

    await fixture.componentInstance.handleLoadMore();
    expect(fixture.componentInstance.offset()).toBe(NOTIFICATIONS_PAGE_SIZE);
    expect(fixture.componentInstance.all()).toHaveLength(0);
  });

  it('filters unread and read notifications', async () => {
    await render(() => Promise.resolve([notification('n1', 'request_received')]));
    service['list'].mockClear();

    await fixture.componentInstance.handleFilter('unread');
    expect(fixture.componentInstance.readState()).toBe(false);
    expect(service['list']).toHaveBeenLastCalledWith({
      offset: 0,
      category: undefined,
      isRead: false,
    });

    service['list'].mockClear();
    await fixture.componentInstance.handleFilter('read');
    expect(fixture.componentInstance.readState()).toBe(true);
    expect(service['list']).toHaveBeenLastCalledWith({
      offset: 0,
      category: undefined,
      isRead: true,
    });

    service['list'].mockClear();
    await fixture.componentInstance.handleFilter('all');
    expect(fixture.componentInstance.readState()).toBeUndefined();
    expect(service['list']).toHaveBeenLastCalledWith({ offset: 0, category: undefined });
  });

  it('clears an unsupported category and does not load beyond the last page', async () => {
    await render(() => Promise.resolve([]));
    service['list'].mockClear();
    service['list'].mockResolvedValue({ items: [], total: 0 });

    await fixture.componentInstance.handleCategory('unsupported');
    expect(fixture.componentInstance.category()).toBeNull();
    expect(service['list']).toHaveBeenCalledWith({ offset: 0, category: undefined });

    service['list'].mockClear();
    await fixture.componentInstance.handleNextPage();
    await fixture.componentInstance.handleLoadMore();
    expect(service['list']).not.toHaveBeenCalled();
    expect(fixture.componentInstance.pageRange()).toEqual({ from: 0, to: 0, total: 0 });
  });

  it('offers to retry when they cannot be loaded', async () => {
    const root = await render(() => Promise.reject(new ApiError(NETWORK_ERROR, 0)));

    expect(root.textContent).toContain('No hemos podido cargar tus notificaciones');
    service['list'].mockResolvedValue({ items: [], total: 0 });
    fixture.componentInstance.handleRetry();
    await fixture.whenStable();
    expect(root.textContent).toContain('Aún no tienes notificaciones');
  });
});
