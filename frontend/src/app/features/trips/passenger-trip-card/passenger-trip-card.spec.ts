import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { passengerTrip } from './passenger-trip.testing';
import { PassengerTrip } from '../my-trips/trip-entries';
import { TripsTab } from '../my-trips/trip-tabs';
import { PassengerTripCard } from './passenger-trip-card';

describe('PassengerTripCard', () => {
  let fixture: ComponentFixture<PassengerTripCard>;

  function render(item: PassengerTrip, tab: TripsTab = 'upcoming'): HTMLElement {
    TestBed.configureTestingModule({
      imports: [PassengerTripCard],
      providers: [provideAppTransloco(), provideIonicAngular(), provideRouter([])],
    });
    fixture = TestBed.createComponent(PassengerTripCard);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('tab', tab);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const next = (root: HTMLElement): string | undefined =>
    root.querySelector('.passenger-trip__next')?.textContent ?? undefined;

  it('shows the trip with its role, status and details', () => {
    const root = render(passengerTrip('accepted', 'confirmed'));

    expect(root.querySelector('.role-tag')?.textContent).toContain('Viajas');
    expect(root.textContent).toContain('Hacia Campus UAL · Parking P1 (Sur)');
    // Quién conduce, las plazas y la matrícula, en la línea del origen; sin
    // el código (en el detalle)
    const from = root.querySelector('.route-lines__from')?.textContent?.replace(/\s+/g, ' ');
    expect(from).toContain('Desde Roquetas de Mar · Conduce Lucía Cortés · 2 plazas');
    expect(from).toContain('Matrícula 1234BCD');
    expect(root.textContent).not.toContain('VJ-');
    expect(root.querySelector('.status--accepted')?.textContent).toContain('Confirmada');
  });

  it('links to its request and leaves cancelling to the detail', () => {
    const root = render(passengerTrip('pending', 'published'));
    // Toda la fila es el enlace (ion-item [routerLink])
    const link = root.querySelector('ion-item.passenger-trip');

    expect(link?.getAttribute('href')).toBe('/tabs/trips/requests/r1');
    expect(link?.getAttribute('aria-label')).toContain('Ver solicitud, viajas:');
    expect(link?.getAttribute('aria-label')).toContain(
      'Roquetas de Mar a Campus UAL · Parking P1 (Sur)',
    );
    expect(link?.getAttribute('aria-label')).toContain('Pendiente');
    expect(root.querySelector('.status--pending')).not.toBeNull();
    expect(root.textContent).not.toContain('Cancelar solicitud');
  });

  it('says the next step: who to wait for when pending; no redundant text when accepted', () => {
    expect(next(render(passengerTrip('pending', 'published')))).toBe(
      'Esperando respuesta de Lucía',
    );
    TestBed.resetTestingModule();
    expect(
      next(render(passengerTrip('accepted', 'confirmed', { pickupAt: '2099-01-15T06:50:00Z' }))),
    ).toBeUndefined();
    TestBed.resetTestingModule();
    expect(next(render(passengerTrip('accepted', 'confirmed')))).toBeUndefined();
  });

  it('has no next step once the trip is over, and gives the reason when not made', () => {
    expect(next(render(passengerTrip('accepted', 'finished'), 'past'))).toBeUndefined();
    TestBed.resetTestingModule();
    const root = render(
      passengerTrip('cancelled', 'finished', { rejectionReason: 'no_show' }),
      'cancelled',
    );
    expect(root.textContent).toContain('No te presentaste');
    expect(root.querySelector('.status--accepted')).toBeNull();
    expect(root.querySelector('.status--danger')?.textContent).toContain('No te presentaste');
  });

  // «Viajaste» solo si llegó a viajar; si no, «Ibas a viajar»
  it('says the passenger rode only when they did', () => {
    const role = (root: HTMLElement): string =>
      root.querySelector('.role-tag')?.textContent?.trim() ?? '';

    expect(role(render(passengerTrip('accepted', 'finished'), 'past'))).toContain('Viajaste');
    TestBed.resetTestingModule();
    const left = render(
      passengerTrip('cancelled', 'finished', { rejectionReason: 'driver_delayed' }),
      'cancelled',
    );
    expect(role(left)).toContain('Ibas a viajar');
  });
});
