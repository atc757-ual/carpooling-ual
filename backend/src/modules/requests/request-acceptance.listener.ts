import { Injectable, OnModuleInit } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import type { Trip } from '../trips/entities/trip.entity';
import { TripLookupService } from '../trips/trip-lookup.service';
import { SeatRequest } from './entities/seat-request.entity';
import { RequestChangesRecorder } from './request-changes';
import { RequestOverlapService } from './request-overlap.service';
import { assertRequestTransition } from './request-status';

@Injectable()
export class RequestAcceptanceListener implements OnModuleInit {
  constructor(
    private readonly changes: RequestChangesRecorder,
    private readonly overlaps: RequestOverlapService,
    private readonly tripLookup: TripLookupService,
  ) {}

  onModuleInit(): void {
    this.changes.onRequestChanged(async (manager, change) => {
      if (change.type === 'request.accepted') {
        await this.cancelOverlappingRequests(
          manager,
          change.request,
          change.trip,
        );
        await this.rejectRemainingPendingIfTripFull(manager, change.trip);
      }
    });
  }

  private async cancelOverlappingRequests(
    manager: EntityManager,
    accepted: SeatRequest,
    acceptedTrip: Trip,
  ): Promise<void> {
    const schedule = await this.overlaps.scheduleForTrip(manager, acceptedTrip);
    const candidates = await this.overlaps.overlappingPendingRequests(manager, {
      passengerId: accepted.passengerId,
      schedule,
      excludedRequestId: accepted.id,
    });
    const pending = await this.overlaps.lockPendingRequests(
      manager,
      candidates,
    );
    const tripsById = await this.tripLookup.findByIds(
      manager,
      pending.map(({ tripId }) => tripId),
    );
    const cancelledRequests: Array<{ request: SeatRequest; trip: Trip }> = [];

    for (const request of pending) {
      const trip = tripsById.get(request.tripId);
      if (trip === undefined) {
        continue;
      }
      assertRequestTransition(request.status, 'cancelled');
      request.status = 'cancelled';
      request.cancelledAt = new Date();
      cancelledRequests.push({ request, trip });
    }

    if (cancelledRequests.length === 0) {
      return;
    }
    const savedRequests = await manager.save(
      cancelledRequests.map(({ request }) => request),
    );
    for (const request of savedRequests) {
      const trip = tripsById.get(request.tripId);
      if (trip !== undefined) {
        // Las escrituras usan la misma conexión y transacción.
        const recordPromise = this.changes.recordOverlapCancellation(
          manager,
          request,
          trip,
        );
        await recordPromise; // NOSONAR: la conexión transaccional requiere escrituras secuenciales
      }
    }
  }

  private async rejectRemainingPendingIfTripFull(
    manager: EntityManager,
    acceptedTrip: Trip,
  ): Promise<void> {
    if (acceptedTrip.availableSeats > 0) {
      return;
    }
    const pending = await manager.find(SeatRequest, {
      where: { tripId: acceptedTrip.id, status: 'pending' },
      lock: { mode: 'pessimistic_write' },
    });
    for (const request of pending) {
      assertRequestTransition(request.status, 'rejected');
      request.status = 'rejected';
      request.rejectionReason = 'trip_full';
      request.answeredAt = new Date();
    }
    if (pending.length === 0) {
      return;
    }
    const saved = await manager.save(pending);
    for (const request of saved) {
      const recordPromise = this.changes.record(manager, {
        type: 'request.rejected',
        request,
        trip: acceptedTrip,
      });
      await recordPromise; // NOSONAR: la conexión transaccional requiere escrituras secuenciales
    }
  }
}
