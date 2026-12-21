import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { DriverTrip } from '../../../core/models/driver.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { passengerTrip } from '../passenger-trip-card/passenger-trip.testing';
import { NextTripCard } from './next-trip-card';

describe('NextTripCard', () => {
  async function render(options: {
    profiles: ('driver' | 'passenger')[];
    driven?: DriverTrip[];
    requestStatus?: 'pending' | 'accepted';
    tripStatus?: DriverTrip['status'];
  }) {
    const ride = passengerTrip(
      options.requestStatus ?? 'accepted',
      options.tripStatus ?? 'confirmed',
    );
    // La primera página de «Próximos», con los dos papeles
    const items = [
      ...(options.driven ?? []).map((trip) => ({ role: 'driver' as const, trip })),
      ...(options.requestStatus ? [{ role: 'passenger' as const, request: ride.request }] : []),
    ];
    const listMyTripEntries = vi.fn().mockResolvedValue({ items, total: items.length });
    const getTrip = vi.fn().mockResolvedValue(ride.trip);
    TestBed.configureTestingModule({
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ id: 'u1' }),
            hasProfile: (profile: 'driver' | 'passenger') => options.profiles.includes(profile),
          },
        },
        { provide: TripsService, useValue: { listMyTripEntries, getTrip } },
      ],
    });
    const fixture = TestBed.createComponent(NextTripCard);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement, listMyTripEntries, getTrip };
  }

  const driverTrip = (status: DriverTrip['status']): DriverTrip =>
    ({
      ...passengerTrip('accepted', status).trip,
      id: 't9',
      requests: [],
    }) as unknown as DriverTrip;

  it('shows the passenger seat with its status, route and a button to the seat', async () => {
    const { fixture, root, listMyTripEntries } = await render({
      profiles: ['passenger'],
      requestStatus: 'accepted',
    });
    const card = fixture.componentInstance;

    expect(listMyTripEntries).toHaveBeenCalledWith('upcoming', 0);
    expect(root.querySelector('.next-trip')).not.toBeNull();
    expect(root.querySelector('.next-trip__time')?.textContent).toContain(':');
    expect(root.querySelector('.role-tag--passenger')?.textContent).toContain('Viajas');
    // «Confirmada», en verde, como en las filas de Tus viajes
    const status = root.querySelector('.status');
    expect(status?.textContent).toContain('Confirmada');
    expect(status?.classList).toContain('status--accepted');
    // La ruta en dos líneas: adónde va y, debajo, desde dónde
    expect(root.querySelector('app-route-lines')?.textContent).toContain('Hacia');
    expect(root.querySelector('app-route-lines')?.textContent).toContain('Desde');
    expect(card.link()).toBe('/tabs/trips/requests/r1');
    expect(root.querySelector('.next-trip__action ion-button')?.textContent).toContain(
      'Ver tu plaza',
    );
    expect(card.isKnown()).toBe(true);
    expect(card.isLive()).toBe(false);
  });

  it('turns amber while the seat waits for an answer, and points to the request', async () => {
    const { root } = await render({ profiles: ['passenger'], requestStatus: 'pending' });

    const status = root.querySelector('.status');
    expect(status?.textContent).toContain('Pendiente');
    expect(status?.classList).toContain('status--pending');
    expect(root.querySelector('.next-trip__action ion-button')?.textContent).toContain(
      'Ver tu solicitud',
    );
  });

  it('marks a driver trip that is only published as information', async () => {
    const { root } = await render({ profiles: ['driver'], driven: [driverTrip('published')] });

    const status = root.querySelector('.status');
    expect(status?.textContent).toContain('Publicado');
    expect(status?.classList).toContain('status--info');
  });

  it('shows the driver trip, and reloads on demand without blinking', async () => {
    const { fixture, root, listMyTripEntries, getTrip } = await render({
      profiles: ['driver'],
      driven: [driverTrip('confirmed')],
    });
    const card = fixture.componentInstance;

    expect(getTrip).not.toHaveBeenCalled();
    expect(root.querySelector('.role-tag--driver')?.textContent).toContain('Conduces');
    expect(card.link()).toBe('/tabs/trips/published/t9');
    expect(root.querySelector('.next-trip__action ion-button')?.textContent).toContain(
      'Ver el viaje',
    );

    // Mientras vuelve a preguntar, sigue el de antes (ni la tarjeta ni el
    // título de Inicio parpadean)
    card.reload();
    expect(card.next()?.trip.id).toBe('t9');
    await fixture.whenStable();
    expect(listMyTripEntries).toHaveBeenCalledTimes(2);
    expect(card.next()?.trip.id).toBe('t9');
  });

  // Con el viaje en marcha, Inicio abre su mapa: la tarjeta no se enseña
  it('shows nothing while the trip is running, but says it is live', async () => {
    const { fixture, root } = await render({
      profiles: ['driver'],
      driven: [driverTrip('in_progress')],
    });

    expect(fixture.componentInstance.isLive()).toBe(true);
    expect(fixture.componentInstance.link()).toBe('/tabs/trips/drive/t9');
    expect(root.querySelector('.next-trip')).toBeNull();
  });

  it('skips the trips of a profile the user does not have', async () => {
    const { root, getTrip } = await render({
      profiles: ['driver'],
      requestStatus: 'accepted',
    });

    expect(getTrip).not.toHaveBeenCalled();
    expect(root.querySelector('.next-trip')).toBeNull();
  });

  it('shows nothing without an upcoming trip', async () => {
    const { root } = await render({ profiles: ['driver', 'passenger'] });

    expect(root.querySelector('.next-trip')).toBeNull();
  });
});
