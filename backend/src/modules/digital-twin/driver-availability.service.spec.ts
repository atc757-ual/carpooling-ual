import { DriverAvailabilityService } from './driver-availability.service';
import { TripTwin } from './model/trip-twin';
import type { DigitalTwinSyncService } from './sync/digital-twin-sync.service';

describe('DriverAvailabilityService', () => {
  const onTrip = new TripTwin('t1');
  onTrip.status = 'in_progress';
  onTrip.driverId = 'd1';
  onTrip.positionAt = new Date('2026-11-30T07:30:00Z');
  onTrip.remainingMin = 10;
  const service = new DriverAvailabilityService({
    twin: { trips: new Map([['t1', onTrip]]) },
  } as unknown as DigitalTwinSyncService);

  it('tells until when each driver is busy, from the live twin', () => {
    expect(service.busyUntil(['d1', 'd2'])).toEqual(
      new Map([['d1', new Date('2026-11-30T07:40:00Z')]]),
    );
  });

  it('returns nothing when asked for no driver', () => {
    expect(service.busyUntil([])).toEqual(new Map());
  });
});
