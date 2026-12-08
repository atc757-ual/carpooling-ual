import type { DataSource, EntityManager } from 'typeorm';
import type { NotificationsService } from '../notifications/notifications.service';
import type { SettingsService } from '../settings/settings.service';
import { TripTwin } from './model/trip-twin';
import type { TwinEvent } from './model/twin-event';
import type {
  DigitalTwinSyncService,
  LiveEventListener,
} from './sync/digital-twin-sync.service';
import { TwinActivity } from './sync/twin-activity';
import { MAX_POSITION_AGE_MS, TripDelayMonitor } from './trip-delay.monitor';

const NOW = new Date('2026-11-30T07:30:00Z');
const MINUTE_MS = 60_000;

// Un viaje en curso con el conductor a ~13 km (por carretera) de la recogida
// de r-1, a 40 km/h (~19,5 min), cuando la recogida era a los 12 min: 8 min
// de retraso
function lateTrip(): TripTwin {
  const trip = new TripTwin('t-1');
  trip.status = 'in_progress';
  trip.position = { type: 'Point', coordinates: [-2.4, 36.8] };
  trip.positionAt = NOW;
  trip.remainingKm = 20;
  trip.remainingMin = 30;
  trip.requests.set('r-1', {
    passengerId: 'p-1',
    seats: 1,
    status: 'accepted',
    isBoarded: false,
    pickupPoint: { type: 'Point', coordinates: [-2.4, 36.89] },
    stopId: null,
    pickupAt: new Date(NOW.getTime() + 12 * MINUTE_MS),
  });
  return trip;
}

function twinEvent(type: string, occurredAt = NOW): TwinEvent {
  return {
    id: `e-${type}`,
    sequence: 1,
    type,
    version: 1,
    sourceEntityId: 't-1',
    payload: {},
    occurredAt,
  };
}

describe('TripDelayMonitor', () => {
  let trips: Map<string, TripTwin>;
  let listener: LiveEventListener;
  let notifications: { hasNotified: jest.Mock; notify: jest.Mock };
  let monitor: TripDelayMonitor;
  let settings: { get: jest.Mock };
  let activity: TwinActivity;
  const manager = {} as EntityManager;

  beforeEach(() => {
    trips = new Map([['t-1', lateTrip()]]);
    notifications = {
      hasNotified: jest.fn().mockResolvedValue(false),
      notify: jest.fn().mockResolvedValue(undefined),
    };
    activity = new TwinActivity();
    const sync = {
      twin: { trips },
      activity,
      onLiveEvent: (registered: LiveEventListener) => {
        listener = registered;
      },
    };
    const dataSource = {
      transaction: (work: (manager: EntityManager) => Promise<unknown>) =>
        work(manager),
    };
    settings = { get: jest.fn().mockResolvedValue({ delayThresholdMin: 5 }) };
    monitor = new TripDelayMonitor(
      sync as unknown as DigitalTwinSyncService,
      notifications as unknown as NotificationsService,
      settings as unknown as SettingsService,
      dataSource as unknown as DataSource,
    );
    monitor.onModuleInit();
  });

  it('notifies the passenger who will wait more than the threshold', async () => {
    await expect(monitor.check('t-1', NOW, NOW)).resolves.toBe(1);

    expect(notifications.notify).toHaveBeenCalledWith(manager, ['p-1'], {
      type: 'trip_delayed',
      tripId: 't-1',
      requestId: 'r-1',
    });
    // Queda en la actividad del gemelo (esquema del panel)
    expect(activity.summary()).toMatchObject({
      delayNotices: 1,
      recent: [{ action: 'delay_notice', tripId: 't-1', count: 1 }],
    });
  });

  it('uses the threshold set in the panel', async () => {
    settings.get.mockResolvedValue({ delayThresholdMin: 120 });

    await expect(monitor.check('t-1', NOW, NOW)).resolves.toBe(0);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('notifies each passenger only once per trip', async () => {
    await monitor.check('t-1', NOW, NOW);
    await expect(monitor.check('t-1', NOW, NOW)).resolves.toBe(0);

    expect(notifications.notify).toHaveBeenCalledTimes(1);
  });

  it('does not repeat a notice given before a restart', async () => {
    notifications.hasNotified.mockResolvedValue(true);

    await expect(monitor.check('t-1', NOW, NOW)).resolves.toBe(0);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('ignores old positions and trips the twin does not know', async () => {
    const stale = new Date(NOW.getTime() - MAX_POSITION_AGE_MS - 1);

    await expect(monitor.check('t-1', stale, NOW)).resolves.toBe(0);
    await expect(monitor.check('t-2', NOW, NOW)).resolves.toBe(0);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('checks on every live position and forgets the trip once it closes', async () => {
    const check = jest.spyOn(monitor, 'check').mockResolvedValue(0);

    listener(twinEvent('trip.position_updated'));
    listener(twinEvent('trip.updated'));
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith('t-1', NOW);

    check.mockRestore();
    await monitor.check('t-1', new Date(), new Date());
    listener(twinEvent('trip.finished'));
    await monitor.check('t-1', new Date(), new Date());
    expect(notifications.notify).toHaveBeenCalledTimes(2);
  });

  it('logs instead of failing when the notice cannot be saved', async () => {
    notifications.notify.mockRejectedValue(new Error('database down'));
    const logged = jest
      .spyOn(monitor['logger'], 'error')
      .mockImplementation(() => undefined);

    listener(twinEvent('trip.position_updated', new Date()));
    await new Promise((resolve) => setImmediate(resolve));

    expect(logged).toHaveBeenCalled();
  });
});
