import type { EntityManager } from 'typeorm';
import type { Trip } from '../trips/entities/trip.entity';
import type { TripLookupService } from '../trips/trip-lookup.service';
import type { TripStatusService } from '../trips/trip-status.service';
import type { DriverDelayService } from './driver-delay.service';
import type { SeatRequest } from './entities/seat-request.entity';
import { RequestNotReplaceableError } from './errors/request-not-replaceable.error';
import type {
  RequestChange,
  RequestChangeListener,
  RequestChangesRecorder,
} from './request-changes';
import { RequestReplacementService } from './request-replacement.service';

const LATE_TRIP = { id: 'late-trip', driverId: 'dan' } as Trip;

function seat(overrides: Partial<SeatRequest> = {}): SeatRequest {
  return {
    id: 'old-seat',
    tripId: LATE_TRIP.id,
    passengerId: 'pia',
    status: 'accepted',
    replacesRequestId: null,
    ...overrides,
  } as SeatRequest;
}

describe('RequestReplacementService', () => {
  let manager: {
    findOneBy: jest.Mock;
    findOneOrFail: jest.Mock;
    find: jest.Mock;
    save: jest.Mock;
  };
  let isReplaceable: jest.Mock;
  let releaseReplacedSeat: jest.Mock;
  let record: jest.Mock;
  let lockTrip: jest.Mock;
  let listener: RequestChangeListener;
  let service: RequestReplacementService;

  beforeEach(() => {
    manager = {
      findOneBy: jest.fn().mockResolvedValue(seat()),
      findOneOrFail: jest.fn().mockResolvedValue(seat()),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn((saved: SeatRequest) => Promise.resolve(saved)),
    };
    isReplaceable = jest.fn().mockResolvedValue(true);
    releaseReplacedSeat = jest.fn().mockResolvedValue(null);
    record = jest.fn().mockResolvedValue(undefined);
    lockTrip = jest.fn().mockResolvedValue(LATE_TRIP);
    const changes = {
      record,
      onRequestChanged: (registered: RequestChangeListener) => {
        listener = registered;
      },
    } as unknown as RequestChangesRecorder;
    service = new RequestReplacementService(
      { isReplaceable, releaseReplacedSeat } as unknown as DriverDelayService,
      changes,
      {
        findById: jest.fn().mockResolvedValue(LATE_TRIP),
      } as unknown as TripLookupService,
      { lockTrip } as unknown as TripStatusService,
    );
    service.onModuleInit();
  });

  function check(
    overrides: Partial<{ passengerId: string; tripId: string }> = {},
  ): Promise<void> {
    return service.assertReplaceable(manager as unknown as EntityManager, {
      passengerId: 'pia',
      tripId: 'other-trip',
      replacesRequestId: 'old-seat',
      ...overrides,
    });
  }

  it('accepts replacing an own delayed seat with another trip', async () => {
    await expect(check()).resolves.toBeUndefined();
    expect(isReplaceable).toHaveBeenCalledWith(manager, {
      request: seat(),
      trip: LATE_TRIP,
    });
  });

  it('refuses a seat of someone else, of the same trip, missing or not delayed', async () => {
    await expect(check({ passengerId: 'dan' })).rejects.toBeInstanceOf(
      RequestNotReplaceableError,
    );
    await expect(check({ tripId: LATE_TRIP.id })).rejects.toBeInstanceOf(
      RequestNotReplaceableError,
    );
    isReplaceable.mockResolvedValueOnce(false);
    await expect(check()).rejects.toBeInstanceOf(RequestNotReplaceableError);
    manager.findOneBy.mockResolvedValueOnce(null);
    await expect(check()).rejects.toBeInstanceOf(RequestNotReplaceableError);
  });

  it('gives the trip of the replaced seat to lock it in order, or null', async () => {
    const em = manager as unknown as EntityManager;
    await expect(
      service.replacedTripId(em, { replacesRequestId: 'old-seat' }),
    ).resolves.toBe(LATE_TRIP.id);
    await expect(
      service.replacedTripId(em, { replacesRequestId: null }),
    ).resolves.toBeNull();
  });

  it('releases the replaced seat when the new request is accepted', async () => {
    const change = {
      type: 'request.accepted',
      request: seat({
        id: 'new',
        tripId: 'other-trip',
        replacesRequestId: 'old-seat',
      }),
      trip: { id: 'other-trip' } as Trip,
    } as RequestChange;

    await listener(manager as unknown as EntityManager, change);

    expect(lockTrip).toHaveBeenCalledWith(manager, LATE_TRIP.id);
    expect(releaseReplacedSeat).toHaveBeenCalledWith(manager, {
      request: seat(),
      trip: LATE_TRIP,
    });
  });

  it('does nothing for other changes or requests that replace nothing', async () => {
    const em = manager as unknown as EntityManager;
    await listener(em, {
      type: 'request.accepted',
      request: seat({ id: 'new' }),
      trip: LATE_TRIP,
    });
    await listener(em, {
      type: 'request.cancelled',
      request: seat({ replacesRequestId: 'old-seat' }),
      trip: LATE_TRIP,
    });

    expect(releaseReplacedSeat).not.toHaveBeenCalled();
  });

  it('cancels the pending replacements when the passenger boards the late car', async () => {
    const pending = seat({
      id: 'new',
      status: 'pending',
      replacesRequestId: 'old-seat',
    });
    manager.find.mockResolvedValue([pending]);

    await service.cancelPendingReplacements(
      manager as unknown as EntityManager,
      { id: 'old-seat' },
    );

    expect(manager.find).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        where: { replacesRequestId: 'old-seat', status: 'pending' },
      }),
    );
    expect(record).toHaveBeenCalledWith(manager, {
      type: 'request.cancelled',
      request: expect.objectContaining({
        id: 'new',
        status: 'cancelled',
      }) as SeatRequest,
      trip: LATE_TRIP,
    });
  });
});
