import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { DriverTrip } from '../../../core/models/driver.model';
import { DriverTrackingService } from '../../../core/services/drivers/driver-tracking.service';
import { DriverTripSummary } from './driver-trip-summary';

const TRIP = {
  id: 't1',
  departureAt: '2099-01-15T06:40:00.000Z',
  offeredSeats: 3,
  availableSeats: 2,
  status: 'published',
  originName: 'Roquetas de Mar',
  destinationName: 'Campus UAL',
} as DriverTrip;

describe('DriverTripSummary', () => {
  let start: ReturnType<typeof vi.fn>;

  function render(trip: DriverTrip, pendingCount = 0): HTMLElement {
    start = vi.fn();
    TestBed.configureTestingModule({
      imports: [DriverTripSummary],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: DriverTrackingService, useValue: { start } },
      ],
    });
    const fixture = TestBed.createComponent(DriverTripSummary);
    fixture.componentRef.setInput('trip', trip);
    fixture.componentRef.setInput('pendingCount', pendingCount);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  // Toda la fila es el enlace (ion-item [routerLink])
  const link = (root: HTMLElement) => root.querySelector('ion-item.driver-summary');

  // Hacia dónde y, debajo, desde dónde; sin el código ni las plazas (en el
  // detalle)
  it('shows the route in two lines and links to the detail', () => {
    const root = render(TRIP);

    expect(root.querySelector('.driver-summary__route')?.textContent?.trim()).toBe(
      'Hacia Campus UALDesde Roquetas de Mar',
    );
    expect(root.textContent).not.toContain('libres');
    expect(root.textContent).not.toContain('VJ-');
    expect(link(root)?.getAttribute('href')).toBe('/tabs/trips/published/t1');
    expect(link(root)?.getAttribute('aria-label')).toContain('Ver solicitudes, conduces:');
    expect(link(root)?.getAttribute('aria-label')).toContain(', Roquetas de Mar a Campus UAL');
    expect(root.querySelector('.role-tag')?.textContent).toContain('Conduces');
    expect(start).not.toHaveBeenCalled();
  });

  it('colors the status by state, always with its text', () => {
    const tone = (status: DriverTrip['status']): string | undefined => {
      TestBed.resetTestingModule();
      const pill = render({ ...TRIP, status }).querySelector('.status');
      return [...(pill?.classList ?? [])].find((name) => name.startsWith('status--'));
    };

    expect(tone('published')).toBe('status--info');
    expect(tone('confirmed')).toBe('status--accepted');
    expect(tone('cancelled')).toBe('status--danger');
    // Hecho, en verde como la plaza del pasajero («Realizado»)
    expect(tone('finished')).toBe('status--accepted');
  });

  it('says when the system closed the trip', () => {
    expect(render({ ...TRIP, status: 'finished', finishedBy: 'system' }).textContent).toContain(
      'Finalizado automático',
    );
    TestBed.resetTestingModule();
    expect(render({ ...TRIP, status: 'finished', finishedBy: 'driver' }).textContent).not.toContain(
      'Finalizado automático',
    );
  });

  it('falls back to generic names without place names', () => {
    const root = render({ ...TRIP, originName: null, destinationName: null } as DriverTrip);

    expect(root.querySelector('.driver-summary__route')?.textContent?.trim()).toBe(
      'Hacia DestinoDesde Origen',
    );
  });

  it('offers to start when the departure is close', () => {
    const departureAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    expect(
      link(render({ ...TRIP, status: 'confirmed', departureAt }))?.getAttribute('aria-label'),
    ).toContain('Iniciar viaje');
  });

  it('keeps showing the requests while it is too early to start', () => {
    expect(link(render({ ...TRIP, status: 'confirmed' }))?.getAttribute('aria-label')).toContain(
      'Ver solicitudes',
    );
  });

  // En curso: al detalle (a «En curso» lleva el aviso de arriba de la lista)
  it('opens the detail of a trip in progress and keeps sharing the position', () => {
    const root = render({ ...TRIP, status: 'in_progress' });

    expect(link(root)?.getAttribute('href')).toBe('/tabs/trips/published/t1');
    expect(link(root)?.getAttribute('aria-label')).toContain('Ver viaje');
    expect(start).toHaveBeenCalledWith('t1');
  });

  it('just opens the trip once it is over', () => {
    expect(link(render({ ...TRIP, status: 'finished' }))?.getAttribute('aria-label')).toContain(
      'Ver viaje',
    );
  });

  it('counts the requests waiting for an answer', () => {
    expect(render(TRIP).querySelector('.driver-summary__pending')).toBeNull();
    TestBed.resetTestingModule();
    expect(render(TRIP, 1).querySelector('.driver-summary__pending')?.textContent).toBe(
      '1 solicitud por responder',
    );
    TestBed.resetTestingModule();
    expect(render(TRIP, 2).querySelector('.driver-summary__pending')?.textContent).toBe(
      '2 solicitudes por responder',
    );
  });
});
