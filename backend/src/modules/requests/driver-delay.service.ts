import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { NotificationsService } from '../notifications/notifications.service';
import type { Trip } from '../trips/entities/trip.entity';
import { TripNotInProgressError } from '../trips/errors/trip-not-in-progress.error';
import { TripStatusService } from '../trips/trip-status.service';
import { TripsService } from '../trips/trips.service';
import { SeatRequest } from './entities/seat-request.entity';
import { AlreadyBoardedError } from './errors/already-boarded.error';
import { DriverNotDelayedError } from './errors/driver-not-delayed.error';
import { InvalidRequestTransitionError } from './errors/invalid-request-transition.error';
import { NotRequestPassengerError } from './errors/not-request-passenger.error';
import { RequestNotFoundError } from './errors/request-not-found.error';
import { RequestChangesRecorder } from './request-changes';
import {
  assertRequestTransition,
  DRIVER_DELAYED_REASON,
} from './request-status';
import { RequestViewsService, type RequestView } from './request-views.service';

// Ciclo de vuelta del gemelo (PR B2): si el gemelo avisó al pasajero de que
// su conductor llega tarde (aviso trip_delayed), puede soltar la plaza antes
// de subir, sin la penalización de cancelar tarde y con la reubicación (como
// cuando el conductor cancela)
@Injectable()
export class DriverDelayService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(SeatRequest)
    private readonly requestsRepository: Repository<SeatRequest>,
    private readonly tripsService: TripsService,
    private readonly tripStatus: TripStatusService,
    private readonly notifications: NotificationsService,
    private readonly changes: RequestChangesRecorder,
    private readonly views: RequestViewsService,
  ) {}

  // Si puede soltar la plaza por el retraso ahora mismo
  async canLeave(passengerId: string, requestId: string): Promise<boolean> {
    const request = await this.getOwnRequest(passengerId, requestId);
    const { trip } = await this.tripsService.getById(request.tripId);
    if (!isLeavable(request, trip)) {
      return false;
    }
    return this.wasWarned(this.requestsRepository.manager, request);
  }

  // Suelta la plaza: el viaje sigue para los demás y, si no queda ninguno,
  // termina (como al bajarse un pasajero en curso). Al conductor se le avisa
  // de que el pasajero ha dejado el viaje (passenger_left)
  async leave(passengerId: string, requestId: string): Promise<RequestView> {
    const { tripId } = await this.getOwnRequest(passengerId, requestId);
    const request = await this.dataSource.transaction(async (manager) => {
      const trip = await this.tripStatus.lockTrip(manager, tripId);
      const locked = await manager.findOneOrFail(SeatRequest, {
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });
      assertLeavable(locked, trip);
      if (!(await this.wasWarned(manager, locked))) {
        throw new DriverNotDelayedError(requestId);
      }
      return this.releaseSeat(manager, trip, locked);
    });
    return this.views.toView(request);
  }

  // Si la plaza puede sustituirse por otro viaje ahora mismo: las mismas
  // condiciones que para soltarla (en curso, sin subir y con aviso de retraso),
  // con el manager de quien llama
  async isReplaceable(
    manager: EntityManager,
    { request, trip }: { request: SeatRequest; trip: Trip },
  ): Promise<boolean> {
    if (!isLeavable(request, trip)) {
      return false;
    }
    return this.wasWarned(manager, request);
  }

  // La sustitución se ha aceptado: suelta la plaza del viaje retrasado como
  // «Dejar el viaje». Con el viaje y la solicitud ya bloqueados por quien
  // llama; si ya no se puede (subió o la dejó antes), no hace nada
  async releaseReplacedSeat(
    manager: EntityManager,
    { request, trip }: { request: SeatRequest; trip: Trip },
  ): Promise<SeatRequest | null> {
    if (!isLeavable(request, trip)) {
      return null;
    }
    return this.releaseSeat(manager, trip, request);
  }

  // Cancela sin penalización (el motivo es el retraso), devuelve la plaza y,
  // si no queda nadie, termina el viaje (como al bajarse un pasajero en curso)
  private async releaseSeat(
    manager: EntityManager,
    trip: Trip,
    locked: SeatRequest,
  ): Promise<SeatRequest> {
    assertRequestTransition(locked.status, 'cancelled');
    locked.status = 'cancelled';
    locked.rejectionReason = DRIVER_DELAYED_REASON;
    locked.cancelledAt = new Date();
    const cancelled = await manager.save(locked);
    await this.tripStatus.releaseSeat(manager, trip, cancelled.seats);
    await this.changes.record(manager, {
      type: 'request.cancelled',
      request: cancelled,
      trip,
    });
    const remaining = await manager.count(SeatRequest, {
      where: { tripId: trip.id, status: 'accepted' },
    });
    if (remaining === 0) {
      await this.tripsService.finishWithoutPassengers(manager, trip);
    }
    return cancelled;
  }

  private async getOwnRequest(
    passengerId: string,
    requestId: string,
  ): Promise<SeatRequest> {
    const request = await this.requestsRepository.findOneBy({ id: requestId });
    if (request === null) {
      throw new RequestNotFoundError(requestId);
    }
    if (request.passengerId !== passengerId) {
      throw new NotRequestPassengerError(requestId);
    }
    return request;
  }

  private wasWarned(
    manager: EntityManager,
    request: SeatRequest,
  ): Promise<boolean> {
    return this.notifications.hasNotified(manager, {
      userId: request.passengerId,
      type: 'trip_delayed',
      tripId: request.tripId,
    });
  }
}

// Con la plaza aceptada, aún sin subir y con el viaje en curso
function isLeavable(request: SeatRequest, trip: Trip): boolean {
  return (
    trip.status === 'in_progress' &&
    request.status === 'accepted' &&
    request.boardedAt === null
  );
}

function assertLeavable(request: SeatRequest, trip: Trip): void {
  if (trip.status !== 'in_progress') {
    throw new TripNotInProgressError(trip.id, trip.status);
  }
  if (request.status !== 'accepted') {
    throw new InvalidRequestTransitionError(request.status, 'cancelled');
  }
  if (request.boardedAt !== null) {
    throw new AlreadyBoardedError(request.id);
  }
}
