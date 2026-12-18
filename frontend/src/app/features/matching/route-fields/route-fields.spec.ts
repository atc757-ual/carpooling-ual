import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { SearchPlace } from '../../../core/models/trip-search.model';
import { LocationError, LocationService } from '../../../core/services/location/location.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { PLACES_SERVICE_STUB, ROQUETAS, stubIntersectionObserver } from '../trip-search.testing';
import { missingRouteText, RouteControls, RouteFields } from './route-fields';

const PARKING_POINT: [number, number] = [-2.4, 36.83];

interface RenderOptions {
  point?: [number, number];
  permission?: string;
  place?: SearchPlace | null;
  // Lo que lanza el dispositivo al pedir la ubicación
  pointError?: Error;
}

describe('RouteFields', () => {
  const reverse = vi.fn();
  let fixture: ComponentFixture<RouteFields>;
  let fields: RouteFields;
  let controls: RouteControls;

  async function render({
    point = ROQUETAS.coordinates,
    permission = 'prompt',
    place = null,
    pointError,
  }: RenderOptions = {}): Promise<HTMLElement> {
    stubIntersectionObserver();
    reverse.mockReset().mockResolvedValue({
      id: 'a1',
      name: 'Avenida del Mediterraneo, 120',
      municipality: 'Almería',
      locality: 'Almería',
      location: { type: 'Point', coordinates: point },
      isCovered: true,
    });
    TestBed.configureTestingModule({
      imports: [RouteFields],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        { provide: PlacesService, useValue: { ...PLACES_SERVICE_STUB, reverse } },
        {
          provide: LocationService,
          useValue: {
            checkPermission: () => Promise.resolve(permission),
            getCurrentPoint: () =>
              pointError ? Promise.reject(pointError) : Promise.resolve(point),
          },
        },
      ],
    });
    controls = {
      place: new FormControl<SearchPlace | null>(place),
      parking: new FormControl('', { nonNullable: true }),
      isToCampus: new FormControl(true, { nonNullable: true }),
    };
    fixture = TestBed.createComponent(RouteFields);
    fixture.componentRef.setInput('controls', controls);
    fields = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('offers the campus parkings, none chosen until one is picked', async () => {
    const root = await render();
    fields.isParkingFocused.set(true);
    fixture.detectChanges();
    const options = root.querySelectorAll(
      '.route-fields__option:not(.route-fields__option--fixed)',
    );

    expect(Array.from(options, (option) => option.textContent?.trim())).toEqual([
      'Campus UAL · Parking P1',
      'Campus UAL · Parking P3',
    ]);
    expect(controls.parking.value).toBe('');
  });

  it('offers the campus map and adds removal only after choosing a parking', async () => {
    const root = await render();

    expect(controls.parking.value).toBe('');
    fields.isParkingFocused.set(true);
    fixture.detectChanges();
    expect(fields.parkingOptions().map(({ kind }) => kind)).toEqual(['parking', 'parking', 'map']);

    controls.parking.setValue('p3');
    TestBed.tick();

    expect(fields.parkingOptions().map(({ kind }) => kind)).toEqual([
      'parking',
      'parking',
      'map',
      'clear',
    ]);
    expect(root.querySelector('.route-fields__option--selected')?.textContent).toContain(
      'Parking P3',
    );
  });

  it('shows the chosen parking on the map', async () => {
    await render();
    const create = vi.spyOn(TestBed.inject(ModalController), 'create').mockResolvedValue({
      present: vi.fn(),
      onDidDismiss: vi.fn().mockResolvedValue({ role: 'cancel' }),
    } as unknown as HTMLIonModalElement);
    controls.parking.setValue('p3');

    await fields.handleViewParking();

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        componentProps: expect.objectContaining({ startOnMap: true, selectedId: 'p3' }),
      }),
    );
  });

  it('switches from the mobile sheet to the desktop dropdown when resized', async () => {
    const media = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(media));
    try {
      const root = await render();
      const create = vi.spyOn(TestBed.inject(ModalController), 'create').mockResolvedValue({
        present: vi.fn(),
        onDidDismiss: vi.fn().mockResolvedValue({ role: 'select', data: 'p3' }),
      } as unknown as HTMLIonModalElement);
      fields.isParkingFocused.set(true);
      expect(fields.parkingOptions()).toEqual([]);
      fields.handleParkingClick('destination');
      await vi.waitFor(() => expect(controls.parking.value).toBe('p3'));
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ componentProps: expect.objectContaining({ startOnMap: false }) }),
      );
      expect(controls.parking.value).toBe('p3');

      media.matches = true;
      media.dispatchEvent(Object.assign(new Event('change'), { matches: true }));
      fields.isParkingFocused.set(true);
      fixture.detectChanges();
      expect(root.querySelector('.route-fields__dropdown')).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Un solo botón, en el móvil y con sitio (antes, en el móvil, un enlace
  // junto a la etiqueta): su nombre dice qué hace
  it('shakes only the missing fields on each try, unless motion is reduced', async () => {
    const animate = vi.fn();
    const original = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = animate;
    const media = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(media));
    try {
      await render();
      expect(animate).not.toHaveBeenCalled();

      // Sin dirección ni parking: los dos
      fixture.componentRef.setInput('errorAttempt', 1);
      fixture.detectChanges();
      expect(animate).toHaveBeenCalledTimes(2);

      // Con el parking: solo la dirección
      controls.parking.setValue('p1');
      fixture.componentRef.setInput('errorAttempt', 2);
      fixture.detectChanges();
      expect(animate).toHaveBeenCalledTimes(3);

      // Con movimiento reducido, nada
      media.matches = true;
      fixture.componentRef.setInput('errorAttempt', 3);
      fixture.detectChanges();
      expect(animate).toHaveBeenCalledTimes(3);
    } finally {
      HTMLElement.prototype.animate = original;
      vi.unstubAllGlobals();
    }
  });

  it('swaps the direction with its one button between the fields', async () => {
    const root = await render();
    const buttons = root.querySelectorAll<HTMLButtonElement>('.route-fields__swap');

    expect(buttons).toHaveLength(1);
    expect(root.querySelector('.route-fields__swap-link')).toBeNull();
    expect(buttons[0].getAttribute('aria-label')).toBe('Cambiar el sentido del viaje');
    buttons[0].click();
    expect(controls.isToCampus.value).toBe(false);
  });

  it('swaps the direction: to the campus or back from it', async () => {
    await render();

    fields.handleSwap();

    expect(controls.isToCampus.value).toBe(false);
    expect(fields.isToCampus()).toBe(false);

    fields.handleSwap();

    expect(fields.isToCampus()).toBe(true);
  });

  describe('with the location already allowed', () => {
    it('fills the origin in with the current place', async () => {
      await render({ permission: 'granted' });

      await vi.waitFor(() => expect(reverse).toHaveBeenCalledWith(ROQUETAS.coordinates));
      expect(fields.isAtCampus()).toBe(false);
    });

    it('leaves the origin empty when the device cannot locate itself', async () => {
      await render({ permission: 'granted', pointError: new LocationError('unavailable') });

      expect(reverse).not.toHaveBeenCalled();
      expect(controls.place.value).toBeNull();
    });

    it('does not ask for the location when it is not allowed yet', async () => {
      await render();

      expect(reverse).not.toHaveBeenCalled();
    });

    // Retirado en Perfil, aunque el permiso del dispositivo siga dado
    it('does not fill the origin in when the user stopped sharing the location', async () => {
      await render({ permission: 'revoked' });

      expect(reverse).not.toHaveBeenCalled();
    });

    it('suggests going home when it is at the campus, and swaps the direction', async () => {
      await render({ point: PARKING_POINT, permission: 'granted' });

      expect(reverse).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(fields.isAtCampus()).toBe(true));

      fields.handleGoHome();

      expect(fields.isAtCampus()).toBe(false);
      expect(controls.isToCampus.value).toBe(false);
    });

    it('keeps the chosen address without requesting the current location', async () => {
      await render({ permission: 'granted', place: ROQUETAS });
      expect(controls.place.value).toEqual(ROQUETAS);
      expect(reverse).not.toHaveBeenCalled();
    });
  });
});

describe('missingRouteText', () => {
  it('names what is missing in route order and by direction', () => {
    const place = { name: 'Calle Real, 1' };
    expect(missingRouteText({ place: null, parking: '', isToCampus: true })).toBe(
      'Falta elegir el origen y el destino.',
    );
    expect(missingRouteText({ place, parking: '', isToCampus: true })).toBe(
      'Falta elegir el destino.',
    );
    expect(missingRouteText({ place, parking: '', isToCampus: false })).toBe(
      'Falta elegir el origen.',
    );
    expect(missingRouteText({ place: null, parking: 'p1', isToCampus: false })).toBe(
      'Falta elegir el destino.',
    );
    expect(missingRouteText({ place, parking: 'p1', isToCampus: true })).toBeNull();
  });
});
