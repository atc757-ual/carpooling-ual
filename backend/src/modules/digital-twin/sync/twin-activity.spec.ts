import type { TwinEvent } from '../model/twin-event';
import { ACTIVITY_LIMIT, TwinActivity, twinsOf } from './twin-activity';

const AT = new Date('2026-12-08T10:00:00Z');

function event(
  sequence: number,
  type: string,
  payload: Record<string, unknown> = {},
): TwinEvent {
  return {
    id: `e-${sequence}`,
    sequence,
    type,
    version: 1,
    sourceEntityId: `entity-${sequence}`,
    payload,
    occurredAt: AT,
  };
}

describe('TwinActivity', () => {
  it('starts empty', () => {
    expect(new TwinActivity(AT).summary()).toEqual({
      startedAt: AT,
      delayNotices: 0,
      seatsReleased: 0,
      recent: [],
    });
  });

  it('keeps the events, the newest first, with their trip and twins', () => {
    const activity = new TwinActivity(AT);
    activity.recordEvent(event(1, 'trip.started'), AT);
    activity.recordEvent(
      event(2, 'request.accepted', { tripId: 'trip-9' }),
      AT,
    );

    expect(activity.summary().recent).toEqual([
      {
        at: AT,
        sequence: 2,
        type: 'request.accepted',
        tripId: 'trip-9',
        twins: ['trip'],
        action: null,
        count: null,
      },
      {
        at: AT,
        sequence: 1,
        type: 'trip.started',
        tripId: 'entity-1',
        twins: ['trip', 'vehicle'],
        action: null,
        count: null,
      },
    ]);
  });

  it('counts a seat released for the delay of the driver', () => {
    const activity = new TwinActivity(AT);
    activity.recordEvent(
      event(1, 'request.cancelled', { rejectionReason: 'driver_delayed' }),
    );
    activity.recordEvent(
      event(2, 'request.cancelled', { rejectionReason: null }),
    );

    const summary = activity.summary();
    expect(summary.seatsReleased).toBe(1);
    expect(summary.recent.map(({ action }) => action)).toEqual([
      null,
      'seat_released',
    ]);
  });

  it('counts the delay notices and skips a check that notified nobody', () => {
    const activity = new TwinActivity(AT);
    activity.recordDelayNotices('trip-1', 2, AT);
    activity.recordDelayNotices('trip-1', 0, AT);

    expect(activity.summary()).toMatchObject({
      delayNotices: 2,
      recent: [
        {
          sequence: null,
          type: 'trip_delayed',
          tripId: 'trip-1',
          action: 'delay_notice',
          count: 2,
        },
      ],
    });
  });

  it('keeps only the latest actions', () => {
    const activity = new TwinActivity(AT);
    for (let sequence = 1; sequence <= ACTIVITY_LIMIT + 3; sequence += 1) {
      activity.recordEvent(event(sequence, 'trip.position_updated'));
    }

    const { recent } = activity.summary();
    expect(recent).toHaveLength(ACTIVITY_LIMIT);
    expect(recent[0].sequence).toBe(ACTIVITY_LIMIT + 3);
  });
});

describe('twinsOf', () => {
  it('names the entity twins each kind of event changes', () => {
    expect(twinsOf('user.updated')).toEqual(['user']);
    expect(twinsOf('trip.position_updated')).toEqual(['trip', 'vehicle']);
    expect(twinsOf('request.boarded')).toEqual(['trip']);
  });
});
