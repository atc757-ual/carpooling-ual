import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { DriverTrip } from '../../../core/models/driver.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { HeadingContentService } from '../../../core/services/ui/heading-content.service';
import { UsualTripService } from '../../matching/usual-trip/usual-trip.service';
import { passengerTrip } from '../../trips/passenger-trip-card/passenger-trip.testing';
import { LiveTabPage } from './live-tab.page';

const driverTrip = (id: string, status: DriverTrip['status'], departureAt: string): DriverTrip =>
  ({
    ...passengerTrip('accepted', status).trip,
    id,
    departureAt,
    requests: [],
  }) as unknown as DriverTrip;

describe('LiveTabPage', () => {
  async function render(driven: DriverTrip[], profiles: ('driver' | 'passenger')[] = ['driver']) {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    const items = driven.map((trip) => ({ role: 'driver' as const, trip }));
    const listMyTripEntries = vi.fn().mockResolvedValue({ items, total: items.length });
    TestBed.configureTestingModule({
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ id: 'u1' }),
            isLoggedIn: () => true,
            hasProfile: (profile: 'driver' | 'passenger') => profiles.includes(profile),
          },
        },
        { provide: TripsService, useValue: { listMyTripEntries, getTrip: vi.fn() } },
        { provide: UsualTripService, useValue: { trip: signal(null) } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LiveTabPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return {
      fixture,
      page: fixture.componentInstance,
      root: fixture.nativeElement as HTMLElement,
      listMyTripEntries,
      navigate,
    };
  }

  const texts = (root: HTMLElement, selector: string): string[] =>
    [...root.querySelectorAll(selector)].map((el) => el.textContent?.trim() ?? '');

  afterEach(() => vi.unstubAllGlobals());

  it('without trips, invites to search or publish and to set up the account', async () => {
    const { page, root } = await render([]);

    expect(page.isEmpty()).toBe(true);
    expect(page.headingText().title).toBe('Aún no tienes viajes');
    expect(root.querySelector('app-empty-state')).not.toBeNull();
    expect(texts(root, '.live-tab-page__actions ion-button')).toEqual([
      'Buscar un viaje',
      'Publicar un viaje',
    ]);
    expect(page.suggestions().map(({ link }) => link)).toEqual([
      '/tabs/profile/preferences',
      '/tabs/profile',
      '/tabs/profile/help',
    ]);
    // Sin trayecto habitual guardado, su tarjeta no se enseña
    expect(root.querySelector('app-usual-trip-card')).toBeNull();
  });

  it('shows the next trip and, below, the ones after it without repeating it', async () => {
    const { page, root } = await render([
      driverTrip('t1', 'confirmed', '2099-01-15T06:40:00.000Z'),
      driverTrip('t2', 'published', '2099-01-16T06:40:00.000Z'),
    ]);

    expect(page.isEmpty()).toBe(false);
    expect(page.headingText().title).toBe('Tu próximo viaje');
    expect(root.querySelector('.next-trip')).not.toBeNull();
    expect(page.following().map(({ id }) => id)).toEqual(['driver-t2']);
    expect(root.querySelectorAll('.live-tab-page__list app-driver-trip-summary')).toHaveLength(1);
    expect(root.querySelector('.live-tab-page__all ion-button')).not.toBeNull();
    // Con viajes: publicar (conduce) y la ayuda
    expect(page.suggestions().map(({ link }) => link)).toEqual([
      '/tabs/publish',
      '/tabs/profile/help',
    ]);
  });

  it('opens the map of a trip in progress once on screen, without keeping Inicio', async () => {
    const { fixture, page, navigate } = await render([
      driverTrip('t9', 'in_progress', '2099-01-15T06:40:00.000Z'),
    ]);

    expect(navigate).not.toHaveBeenCalled();
    page.ionViewDidEnter();
    fixture.detectChanges();
    TestBed.tick();

    expect(navigate).toHaveBeenCalledWith('/tabs/trips/drive/t9', { replaceUrl: true });
    // El de en marcha no sale entre los siguientes
    expect(page.following()).toEqual([]);
  });

  it('asks again when coming back, and shows its title only while on screen', async () => {
    const { fixture, page, listMyTripEntries } = await render([]);
    const heading = TestBed.inject(HeadingContentService);
    const show = vi.spyOn(heading, 'show');
    const clear = vi.spyOn(heading, 'clear');
    const calls = listMyTripEntries.mock.calls.length;

    page.ionViewWillEnter();
    await fixture.whenStable();
    expect(listMyTripEntries.mock.calls.length).toBeGreaterThan(calls);
    expect(show).toHaveBeenCalled();
    page.ionViewDidEnter();
    page.ionViewWillLeave();
    expect(clear).toHaveBeenCalled();
  });
});
