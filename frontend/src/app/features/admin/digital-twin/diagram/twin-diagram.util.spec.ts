import { TwinActivityEntry } from '../../../../core/models/digital-twin.model';
import {
  activityLine,
  delayText,
  lagChart,
  pickupOffsetPercent,
  pickupTone,
  shortId,
} from './twin-diagram.util';

const TRIP_ID = '3f2a9c1d-0000-4000-8000-000000000001';

function entry(overrides: Partial<TwinActivityEntry> = {}): TwinActivityEntry {
  return {
    at: '2026-12-08T09:42:03.000Z',
    sequence: 1834,
    type: 'trip.position_updated',
    tripId: TRIP_ID,
    twins: ['trip', 'vehicle'],
    action: null,
    count: null,
    ...overrides,
  };
}

describe('activityLine', () => {
  it('tells which twins an event changed, at the campus time', () => {
    expect(activityLine(entry(), 0)).toMatchObject({
      time: '10:42:03',
      detail: 'Nº 1834 · gemelo de viaje y vehículo 3f2a9c1d',
      isAction: false,
      tripId: TRIP_ID,
    });
  });

  it('describes the delay notices and the seats released', () => {
    const notice = activityLine(
      entry({ sequence: null, type: 'trip_delayed', action: 'delay_notice', count: 2 }),
      0,
    );
    expect(notice).toMatchObject({
      title: 'Aviso de retraso',
      detail: 'Viaje 3f2a9c1d: avisado 2 pasajeros',
      isAction: true,
    });
    expect(activityLine(entry({ action: 'delay_notice', count: 1 }), 0).detail).toBe(
      'Viaje 3f2a9c1d: avisado 1 pasajero',
    );
    expect(activityLine(entry({ action: 'seat_released' }), 0).detail).toBe(
      'Viaje 3f2a9c1d: un pasajero suelta su plaza por el retraso',
    );
  });

  it('leaves out the trip when the event has none', () => {
    const line = activityLine(entry({ tripId: null, twins: ['user'], type: 'user.updated' }), 3);

    expect(line.detail).toBe('Nº 1834 · gemelo de usuario');
    expect(line.tripId).toBeNull();
  });
});

describe('lagChart', () => {
  it('draws the samples and the target line on the same scale', () => {
    const chart = lagChart([0, 550, 1100], 100, 50);

    // De 0 a 1100 × 1,1 = 1210 ms
    expect(chart.points).toBe('0,50 50,27.3 100,4.5');
    expect(chart.targetY).toBe(8.7);
  });

  it('keeps the target in view with small lags', () => {
    expect(lagChart([100], 100, 50)).toEqual({ points: '0,45.5', targetY: 4.5 });
  });
});

describe('pickupTone', () => {
  it('is on time, late without notice or over the threshold', () => {
    expect(pickupTone(-3, 5)).toBe('success');
    expect(pickupTone(0, 5)).toBe('success');
    expect(pickupTone(5, 5)).toBe('warning');
    expect(pickupTone(6, 5)).toBe('danger');
  });
});

describe('pickupOffsetPercent', () => {
  it('places the delay between 15 min early and 30 min late', () => {
    expect(pickupOffsetPercent(-15)).toBe(0);
    expect(pickupOffsetPercent(0)).toBeCloseTo(33.3, 1);
    expect(pickupOffsetPercent(30)).toBe(100);
    expect(pickupOffsetPercent(90)).toBe(100);
    expect(pickupOffsetPercent(-40)).toBe(0);
  });
});

describe('delayText', () => {
  it('says how early or late', () => {
    expect(delayText(0)).toBe('a la hora');
    expect(delayText(7)).toBe('7 min tarde');
    expect(delayText(-2)).toBe('2 min antes');
  });
});

describe('shortId', () => {
  it('keeps the first 8 characters', () => {
    expect(shortId(TRIP_ID)).toBe('3f2a9c1d');
  });
});
