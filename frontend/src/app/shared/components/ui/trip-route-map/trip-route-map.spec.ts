import { initAppTranslations } from '../../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TripRoute } from '../../../../core/models/trip-route.model';
import { RoutePoint, TripRouteMap } from './trip-route-map';

const ROUTE: TripRoute = {
  tripId: 't1',
  distanceKm: 18.4,
  durationMin: 21,
  geometry: {
    type: 'LineString',
    coordinates: [
      [-2.6132, 36.7642],
      [-2.4053, 36.8297],
    ],
  },
  source: 'osrm',
  tripStatus: 'confirmed',
  startedAt: null,
  estimatedArrivalAt: null,
};
const ORIGIN: RoutePoint = { coordinates: [-2.6132, 36.7642], label: 'Roquetas de Mar' };
const PICKUP: RoutePoint = { coordinates: [-2.55, 36.78], label: 'Aguadulce' };
const DESTINATION: RoutePoint = { coordinates: [-2.4053, 36.8297], label: 'Campus UAL' };

describe('TripRouteMap', () => {
  beforeEach(() => initAppTranslations());

  let fixture: ComponentFixture<TripRouteMap>;
  const observe = vi.fn();
  const disconnect = vi.fn();

  async function render(
    pickup?: RoutePoint,
    { route = ROUTE, origin = ORIGIN }: { route?: TripRoute; origin?: RoutePoint } = {},
  ): Promise<HTMLElement> {
    fixture = TestBed.createComponent(TripRouteMap);
    fixture.componentRef.setInput('route', route);
    fixture.componentRef.setInput('origin', origin);
    fixture.componentRef.setInput('destination', DESTINATION);
    if (pickup) {
      fixture.componentRef.setInput('pickups', [pickup]);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    // Leaflet se carga con un import dinámico: se espera a que pinte
    await vi.waitFor(() => expect(observe).toHaveBeenCalled());
    return fixture.nativeElement as HTMLElement;
  }

  const legend = (root: HTMLElement): string[] =>
    [...root.querySelectorAll('.trip-route-map__legend-item')].map(
      (item) => item.textContent?.trim() ?? '',
    );

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = observe;
        disconnect = disconnect;
      },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('draws the start and the destination, without a pickup', async () => {
    const root = await render();

    expect(legend(root)).toEqual(['S Salida', 'D Destino']);
    expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).toBe(
      'Ruta del conductor: Roquetas de Mar a Campus UAL',
    );
    expect(root.querySelectorAll('.trip-route-map__marker')).toHaveLength(2);
  });

  it('adds the pickup when there is one', async () => {
    const root = await render(PICKUP);

    expect(legend(root)).toEqual(['S Salida', 'R Recogida', 'D Destino']);
    expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).toContain(
      'recogida en Aguadulce',
    );
    expect(root.querySelectorAll('.trip-route-map__marker--pickup')).toHaveLength(1);
  });

  // Quien no tiene plaza: sin el trazado y con la salida como una zona
  it('draws only the points, with the zone of an approximate one, without the route', async () => {
    const root = await render(PICKUP, {
      route: { ...ROUTE, geometry: null },
      origin: { ...ORIGIN, isApproximate: true },
    });

    expect(legend(root)).toEqual(['S Salida', 'R Recogida', 'D Destino', 'Zona aproximada']);
    expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).toContain(
      'Zona aproximada del viaje: Roquetas de Mar a Campus UAL',
    );
    expect(root.querySelectorAll('.trip-route-map__marker')).toHaveLength(3);
    expect(root.querySelectorAll('.trip-route-map__zone')).toHaveLength(1);
  });

  it('stops watching the size when it is destroyed', async () => {
    await render();
    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
  });

  it('updates the route dynamically when map already exists', async () => {
    await render();
    const updatedRoute: TripRoute = {
      ...ROUTE,
      geometry: {
        type: 'LineString',
        coordinates: [
          [-2.6, 36.75],
          [-2.5, 36.8],
          [-2.4, 36.83],
        ],
      },
    };
    fixture.componentRef.setInput('route', updatedRoute);
    fixture.detectChanges();
    await fixture.whenStable();

    const emptyRoute: TripRoute = {
      ...ROUTE,
      geometry: null,
    };
    fixture.componentRef.setInput('route', emptyRoute);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('draws the car while the trip is in progress', async () => {
    fixture = TestBed.createComponent(TripRouteMap);
    fixture.componentRef.setInput('route', ROUTE);
    fixture.componentRef.setInput('origin', ORIGIN);
    fixture.componentRef.setInput('destination', DESTINATION);
    fixture.componentRef.setInput('car', { coordinates: [-2.5, 36.8], label: 'el coche, ahora' });
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(observe).toHaveBeenCalled());
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelectorAll('.trip-live-map__car-marker')).toHaveLength(1);
    expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).toContain(
      'el coche, ahora',
    );
    expect(legend(root)).toContain('Coche: dónde va ahora');
  });

  it('handles mobile dragging toggle on zoom, pre-existing leaflet id, and guard branches', async () => {
    const leafletModule = await import('leaflet');
    const browser = (
      ((leafletModule as unknown as { default?: typeof leafletModule }).default ?? leafletModule)
        .Browser as unknown as { mobile: boolean }
    );
    const origMobile = browser.mobile;
    browser.mobile = true;

    try {
      fixture = TestBed.createComponent(TripRouteMap);
      const instance = fixture.componentInstance as unknown as {
        updateRoute: (r: TripRoute) => void;
        drawMarkers: (m: unknown[]) => void;
        map: { setZoom: (z: number) => void; getZoom: () => number } | null;
      };
      // Guard branches when leaflet/map are not yet initialized
      instance.updateRoute(ROUTE);
      instance.drawMarkers([]);

      const canvas = fixture.nativeElement.querySelector(
        '.trip-route-map__canvas',
      ) as HTMLElement & {
        _leaflet_id?: number;
      };
      canvas._leaflet_id = 999;

      fixture.componentRef.setInput('route', ROUTE);
      fixture.componentRef.setInput('origin', ORIGIN);
      fixture.componentRef.setInput('destination', { ...DESTINATION, isApproximate: true });
      fixture.detectChanges();
      await fixture.whenStable();
      await vi.waitFor(() => expect(observe).toHaveBeenCalled());

      const map = instance.map!;
      const initialZoom = map.getZoom();
      map.setZoom(initialZoom + 1);
      map.setZoom(initialZoom);

      fixture.componentInstance.ngOnDestroy();
      canvas._leaflet_id = 999;
      fixture.destroy();
      expect(canvas._leaflet_id).toBeUndefined();
    } finally {
      browser.mobile = origMobile;
    }
  });
});
