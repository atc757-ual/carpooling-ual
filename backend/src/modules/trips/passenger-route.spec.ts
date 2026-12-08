import type { LineString } from 'typeorm';
import { passengerRoute } from './passenger-route';

const LINE: LineString = {
  type: 'LineString',
  coordinates: [
    [-2.6, 36.75],
    [-2.55, 36.78],
    [-2.5, 36.8],
    [-2.45, 36.82],
    [-2.4, 36.83],
  ],
};

describe('passengerRoute', () => {
  it('starts at the pickup, from the nearest point of the route', () => {
    expect(passengerRoute(LINE, { from: [-2.51, 36.8] }).coordinates).toEqual([
      [-2.51, 36.8],
      [-2.5, 36.8],
      [-2.45, 36.82],
      [-2.4, 36.83],
    ]);
  });

  it('ends at the dropoff, at the nearest point of the route', () => {
    expect(passengerRoute(LINE, { to: [-2.56, 36.78] }).coordinates).toEqual([
      [-2.6, 36.75],
      [-2.55, 36.78],
      [-2.56, 36.78],
    ]);
  });

  it('keeps only the stretch between both', () => {
    expect(
      passengerRoute(LINE, { from: [-2.55, 36.78], to: [-2.45, 36.82] })
        .coordinates,
    ).toHaveLength(5);
  });

  it('joins them in a straight line if the dropoff comes before the pickup', () => {
    expect(
      passengerRoute(LINE, { from: [-2.4, 36.83], to: [-2.6, 36.75] })
        .coordinates,
    ).toEqual([
      [-2.4, 36.83],
      [-2.6, 36.75],
    ]);
  });
});
