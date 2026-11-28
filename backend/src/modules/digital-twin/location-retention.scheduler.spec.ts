import type { EventsService } from '../../events/events.service';
import {
  LOCATION_RETENTION_MS,
  LocationRetentionScheduler,
} from './location-retention.scheduler';
import type { DigitalTwinSyncService } from './sync/digital-twin-sync.service';

const NOW = new Date('2026-11-29T03:30:00Z');

describe('LocationRetentionScheduler', () => {
  let events: {
    listTripsToRedact: jest.Mock;
    redactTripLocations: jest.Mock;
  };
  let scheduler: LocationRetentionScheduler;

  beforeEach(() => {
    events = {
      listTripsToRedact: jest.fn().mockResolvedValue(['t-1', 't-2']),
      redactTripLocations: jest.fn().mockResolvedValue(undefined),
    };
    // El gemelo conoce t-1 (con sus km); t-2 aún no (p. ej. tras arrancar)
    const trips = new Map([['t-1', { route: { travelledKm: 8.5 } }]]);
    scheduler = new LocationRetentionScheduler(
      events as unknown as EventsService,
      { twin: { trips } } as unknown as DigitalTwinSyncService,
    );
  });

  it('redacts the trips closed more than 24 h ago, keeping their km', async () => {
    const redacted = await scheduler.redactExpired(NOW);

    expect(events.listTripsToRedact).toHaveBeenCalledWith(
      new Date(NOW.getTime() - LOCATION_RETENTION_MS),
    );
    expect(events.redactTripLocations).toHaveBeenCalledTimes(1);
    expect(events.redactTripLocations).toHaveBeenCalledWith(
      [{ tripId: 't-1', travelledKm: 8.5 }],
      NOW,
    );
    expect(redacted).toBe(1);
  });

  it('runs every night without failing when there is nothing to do', async () => {
    events.listTripsToRedact.mockResolvedValue([]);

    await expect(scheduler.handleCron()).resolves.toBeUndefined();
    expect(events.redactTripLocations).toHaveBeenCalledWith(
      [],
      expect.any(Date),
    );
  });

  it('logs how many trips it redacted', async () => {
    await expect(scheduler.handleCron()).resolves.toBeUndefined();
    expect(events.redactTripLocations).toHaveBeenCalledTimes(1);
  });
});
