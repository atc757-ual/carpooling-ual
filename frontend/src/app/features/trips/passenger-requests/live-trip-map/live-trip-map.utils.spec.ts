import {
  areTogether,
  distanceMeters,
  estimatePickupMinutes,
  etaMinutes,
  interpolateLatLng,
  shouldRenderPassengerMarker,
  splitRoute,
} from './live-trip-map.utils';

describe('live trip map utilities', () => {
  it('measures distance between GeoJSON points in meters', () => {
    expect(distanceMeters([-2.46, 36.84], [-2.46, 36.84])).toBe(0);
    expect(distanceMeters([0, 0], [0, 0.001])).toBeGreaterThan(100);
  });

  it('rounds the minutes, and gives none with one or less', () => {
    expect(etaMinutes(9.6)).toBe(10);
    expect(etaMinutes(1.4)).toBeNull();
  });

  it('estimates pickup time at 30 km/h with a one minute minimum', () => {
    expect(estimatePickupMinutes([0, 0], [0.009, 0])).toBe(2);
    expect(estimatePickupMinutes([0, 0], [0.00001, 0])).toBe(1);
  });

  it('treats the passenger as in the car within 30 meters', () => {
    expect(areTogether([0, 0], [0.0001, 0])).toBe(true);
    expect(areTogether([0, 0], [0.001, 0])).toBe(false);
  });

  it('hides the passenger marker only when the car is within range', () => {
    expect(shouldRenderPassengerMarker(null, [0, 0])).toBe(true);
    expect(shouldRenderPassengerMarker([0, 0], [0.0001, 0])).toBe(false);
    expect(shouldRenderPassengerMarker([0, 0], [0.001, 0])).toBe(true);
    expect(shouldRenderPassengerMarker([0, 0], null)).toBe(false);
  });

  it('interpolates marker coordinates and clamps progress', () => {
    expect(interpolateLatLng([0, 0], [10, 20], 0.5)).toEqual([5, 10]);
    expect(interpolateLatLng([0, 0], [10, 20], 2)).toEqual([10, 20]);
  });

  describe('splitRoute', () => {
    // [latitud, longitud], en el ecuador: los grados de longitud no se deforman
    const ROUTE: [number, number][] = [
      [0, 0],
      [0, 1],
      [0, 2],
    ];

    it('leaves an empty route as it is', () => {
      expect(splitRoute([], [0, 0])).toEqual({ travelled: [], remaining: [] });
    });

    it('splits at the vertex the car is on', () => {
      expect(splitRoute(ROUTE, [0, 1])).toEqual({
        travelled: [
          [0, 0],
          [0, 1],
        ],
        remaining: [
          [0, 1],
          [0, 1],
          [0, 2],
        ],
      });
    });

    it('splits at the projection of the car between two vertices', () => {
      expect(splitRoute(ROUTE, [0.1, 0.5])).toEqual({
        travelled: [
          [0, 0],
          [0, 0.5],
        ],
        remaining: [
          [0, 0.5],
          [0, 1],
          [0, 2],
        ],
      });
    });

    it('takes the nearest point of the route when the car is off it', () => {
      expect(splitRoute(ROUTE, [0, -3])).toEqual({
        travelled: [
          [0, 0],
          [0, 0],
        ],
        remaining: ROUTE,
      });
      expect(splitRoute(ROUTE, [0, 5])).toEqual({
        travelled: ROUTE,
        remaining: [
          [0, 2],
          [0, 2],
        ],
      });
    });
  });
});
