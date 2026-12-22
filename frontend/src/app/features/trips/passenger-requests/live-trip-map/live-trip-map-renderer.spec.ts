import { initAppTranslations } from '../../../../core/i18n/testing-transloco';
import type * as Leaflet from 'leaflet';
import { vi } from 'vitest';
import { GeoPoint } from '../../../../core/models/place.model';
import { TripPosition } from '../../../../core/models/trip-position.model';
import { CurrentLocation } from '../../../../core/services/location/location.service';
import { LiveTripMapRenderer } from './live-trip-map-renderer';

const CENTER: GeoPoint = { type: 'Point', coordinates: [-2.46, 36.84] };
const PICKUP: GeoPoint = { type: 'Point', coordinates: [-2.45, 36.84] };
const POSITION: TripPosition = {
  tripId: 't1',
  position: { type: 'Point', coordinates: [-2.46, 36.84] },
  recordedAt: '2026-11-01T20:00:00.000Z',
  remainingKm: 1,
  remainingMin: 2,
  remainingSource: 'estimated',
  estimatedArrivalAt: '2026-11-01T20:02:00.000Z',
};
const PASSENGER: CurrentLocation = { coordinates: [-2.44, 36.84], accuracy: 12 };

describe('LiveTripMapRenderer', () => {
  beforeEach(() => initAppTranslations());

  const map = {
    setView: vi.fn(),
    fitBounds: vi.fn(),
    invalidateSize: vi.fn(),
    remove: vi.fn(),
  };
  const marker = {
    addTo: vi.fn(),
    remove: vi.fn(),
    setLatLng: vi.fn(),
    getLatLng: vi.fn(() => ({ lat: 36.84, lng: -2.46 })),
  };
  const accuracyCircle = {
    addTo: vi.fn(),
    remove: vi.fn(),
    setLatLng: vi.fn().mockReturnThis(),
    setRadius: vi.fn(),
  };
  const passengerMarker = {
    addTo: vi.fn(),
    remove: vi.fn(),
    setLatLng: vi.fn(),
  };
  const remainingLine = { addTo: vi.fn(), remove: vi.fn(), setLatLngs: vi.fn() };
  const travelledLine = { addTo: vi.fn(), remove: vi.fn(), setLatLngs: vi.fn() };
  const resizeObserver = { observe: vi.fn(), disconnect: vi.fn() };
  const leaflet = {
    map: vi.fn(),
    tileLayer: vi.fn(),
    marker: vi.fn(),
    divIcon: vi.fn(),
    circle: vi.fn(),
    circleMarker: vi.fn(),
    latLngBounds: vi.fn(),
    polyline: vi.fn(),
  };
  let renderer: LiveTripMapRenderer;
  let element: HTMLElement;

  beforeEach(() => {
    vi.clearAllMocks();
    map.setView.mockReturnValue(map);
    leaflet.map.mockReturnValue(map);
    leaflet.tileLayer.mockReturnValue({ addTo: vi.fn() });
    marker.addTo.mockReturnThis();
    leaflet.marker.mockReturnValue(marker);
    leaflet.divIcon.mockReturnValue({});
    accuracyCircle.addTo.mockReturnThis();
    leaflet.circle.mockReturnValue(accuracyCircle);
    passengerMarker.addTo.mockReturnThis();
    leaflet.circleMarker.mockReturnValue(passengerMarker);
    leaflet.latLngBounds.mockReturnValue({});
    remainingLine.addTo.mockReturnThis();
    travelledLine.addTo.mockReturnThis();
    leaflet.polyline.mockReturnValueOnce(remainingLine).mockReturnValueOnce(travelledLine);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = resizeObserver.observe;
        disconnect = resizeObserver.disconnect;
      },
    );
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        callback(performance.now() + 1_500);
        return 1;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    renderer = new LiveTripMapRenderer(leaflet as unknown as typeof Leaflet);
    element = document.createElement('div');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('initializes the OSM map and observes its container size', () => {
    renderer.initialize(element, CENTER);

    expect(leaflet.map).toHaveBeenCalledWith(element, {
      scrollWheelZoom: false,
      zoomControl: false,
    });
    expect(leaflet.tileLayer).toHaveBeenCalledWith(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      expect.objectContaining({ maxZoom: 19 }),
    );
    expect(resizeObserver.observe).toHaveBeenCalledWith(element);
  });

  it('draws the car, pickup and passenger, animates updates and centers once', () => {
    renderer.initialize(element, CENTER);
    renderer.render(POSITION, PASSENGER, PICKUP, 'Recogida', CENTER, true);

    expect(leaflet.marker).toHaveBeenCalledTimes(2);
    expect(leaflet.circle).toHaveBeenCalledOnce();
    expect(leaflet.circleMarker).toHaveBeenCalledOnce();
    expect(map.fitBounds).toHaveBeenCalledOnce();

    const updatedPosition = {
      ...POSITION,
      position: { type: 'Point' as const, coordinates: [-2.459, 36.84] as [number, number] },
    };
    renderer.render(updatedPosition, PASSENGER, PICKUP, 'Recogida', CENTER, true);

    expect(marker.setLatLng).toHaveBeenCalled();
    expect(accuracyCircle.setLatLng).toHaveBeenCalled();
    expect(passengerMarker.setLatLng).toHaveBeenCalled();
    expect(map.fitBounds).toHaveBeenCalledOnce();
  });

  it('removes the passenger marker when the passenger is already in the car', () => {
    const nearby = { ...PASSENGER, coordinates: [-2.4601, 36.84] as [number, number] };
    renderer.initialize(element, CENTER);
    renderer.render(POSITION, nearby, PICKUP, 'Recogida', CENTER, true);

    expect(leaflet.circle).not.toHaveBeenCalled();
    expect(leaflet.circleMarker).not.toHaveBeenCalled();
  });

  it('uses a single point when centering without a position or pickup', () => {
    renderer.initialize(element, CENTER);
    renderer.center(null, null, null, CENTER);

    // Un solo punto: sus límites, hasta el zoom 15 (y el hueco de la hoja)
    expect(map.fitBounds).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ maxZoom: 15 }),
    );
  });

  it('removes the pickup and cleans up map resources', () => {
    renderer.initialize(element, CENTER);
    renderer.render(POSITION, null, PICKUP, 'Recogida', CENTER, false);
    renderer.render(POSITION, null, null, 'Recogida', CENTER, false);
    renderer.render(
      {
        ...POSITION,
        position: { type: 'Point', coordinates: [-2.459, 36.84] },
      },
      null,
      null,
      'Recogida',
      CENTER,
      false,
    );
    renderer.destroy();

    expect(marker.remove).toHaveBeenCalledOnce();
    expect(resizeObserver.disconnect).toHaveBeenCalledOnce();
    expect(map.remove).toHaveBeenCalledOnce();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
  });

  describe('route', () => {
    // [longitud, latitud], como la da la API; el coche (POSITION) va por la mitad
    const ROUTE: [number, number][] = [
      [-2.47, 36.84],
      [-2.46, 36.84],
      [-2.45, 36.84],
    ];

    it('draws nothing without a route', () => {
      renderer.initialize(element, CENTER);
      renderer.setRoute(null);
      renderer.render(POSITION, null, null, 'Recogida', CENTER, true);

      expect(leaflet.polyline).not.toHaveBeenCalled();
    });

    it('creates the remaining (dashed) and travelled lines split at the car', () => {
      renderer.initialize(element, CENTER);
      renderer.setRoute(ROUTE);
      renderer.render(POSITION, null, null, 'Recogida', CENTER, true);

      expect(leaflet.polyline).toHaveBeenCalledTimes(2);
      const [remaining, remainingOptions] = leaflet.polyline.mock.calls[0];
      const [travelled, travelledOptions] = leaflet.polyline.mock.calls[1];
      expect(remaining).toEqual([
        [36.84, -2.46],
        [36.84, -2.46],
        [36.84, -2.45],
      ]);
      expect(remainingOptions).toEqual(expect.objectContaining({ dashArray: '6 8' }));
      expect(travelled).toEqual([
        [36.84, -2.47],
        [36.84, -2.46],
      ]);
      expect(travelledOptions).not.toHaveProperty('dashArray');
      expect(remainingLine.addTo).toHaveBeenCalledWith(map);
      expect(travelledLine.addTo).toHaveBeenCalledWith(map);
    });

    it('updates both lines with setLatLngs as the car moves', () => {
      renderer.initialize(element, CENTER);
      renderer.setRoute(ROUTE);
      renderer.render(POSITION, null, null, 'Recogida', CENTER, true);
      renderer.render(
        { ...POSITION, position: { type: 'Point', coordinates: [-2.455, 36.84] } },
        null,
        null,
        'Recogida',
        CENTER,
        true,
      );

      expect(leaflet.polyline).toHaveBeenCalledTimes(2);
      expect(remainingLine.setLatLngs).toHaveBeenCalledWith([
        [36.84, -2.455],
        [36.84, -2.45],
      ]);
      expect(travelledLine.setLatLngs).toHaveBeenCalledWith([
        [36.84, -2.47],
        [36.84, -2.46],
        [36.84, -2.455],
      ]);
    });

    it('removes both lines when the route goes away', () => {
      renderer.initialize(element, CENTER);
      renderer.setRoute(ROUTE);
      renderer.render(POSITION, null, null, 'Recogida', CENTER, true);
      renderer.setRoute(null);
      renderer.render(POSITION, null, null, 'Recogida', CENTER, true);

      expect(remainingLine.remove).toHaveBeenCalledOnce();
      expect(travelledLine.remove).toHaveBeenCalledOnce();
    });
  });
});
