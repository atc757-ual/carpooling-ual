import { Injectable, OnModuleInit } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { TripLookupService } from '../trips/trip-lookup.service';
import { TripStatusService } from '../trips/trip-status.service';
import { DriverDelayService } from './driver-delay.service';
import { SeatRequest } from './entities/seat-request.entity';
import { RequestNotReplaceableError } from './errors/request-not-replaceable.error';
import { RequestChangesRecorder } from './request-changes';
import { assertRequestTransition } from './request-status';

// Pedir otro viaje sin soltar la plaza del que llega tarde (16/12/2026): el
// pasajero pide plaza «en sustitución» de la suya y la conserva hasta que le
// aceptan la nueva; entonces se suelta como con «Dejar el viaje». Si sube
// antes al coche retrasado, la petición nueva se cancela. Nunca se queda sin
// plaza por buscar otra
@Injectable()
export class RequestReplacementService implements OnModuleInit {
  constructor(
    private readonly driverDelay: DriverDelayService,
    private readonly changes: RequestChangesRecorder,
    private readonly tripLookup: TripLookupService,
    private readonly tripStatus: TripStatusService,
  ) {}

  onModuleInit(): void {
    this.changes.onRequestChanged(async (manager, change) => {
      if (
        change.type === 'request.accepted' &&
        change.request.replacesRequestId !== null
      ) {
        await this.releaseReplacedSeat(
          manager,
          change.request.replacesRequestId,
        );
      }
    });
  }

  // Al pedir la plaza nueva: la sustituida es suya, de otro viaje, aceptada,
  // sin subir, con el viaje en curso y con aviso de retraso
  async assertReplaceable(
    manager: EntityManager,
    {
      passengerId,
      tripId,
      replacesRequestId,
    }: { passengerId: string; tripId: string; replacesRequestId: string },
  ): Promise<void> {
    const request = await manager.findOneBy(SeatRequest, {
      id: replacesRequestId,
    });
    const trip =
      request && (await this.tripLookup.findById(manager, request.tripId));
    const isReplaceable =
      request !== null &&
      trip !== null &&
      request.passengerId === passengerId &&
      request.tripId !== tripId &&
      (await this.driverDelay.isReplaceable(manager, { request, trip }));
    if (!isReplaceable) {
      throw new RequestNotReplaceableError(replacesRequestId);
    }
  }

  // El viaje de la plaza sustituida, para bloquearlo junto con el nuevo (en
  // orden, antes de aceptar) y evitar interbloqueos con su conductor
  async replacedTripId(
    manager: EntityManager,
    request: Pick<SeatRequest, 'replacesRequestId'>,
  ): Promise<string | null> {
    if (request.replacesRequestId === null) {
      return null;
    }
    const replaced = await manager.findOneBy(SeatRequest, {
      id: request.replacesRequestId,
    });
    return replaced?.tripId ?? null;
  }

  // Al subir al coche retrasado: sus peticiones de sustitución pendientes ya
  // no hacen falta. Con el viaje retrasado ya bloqueado por quien llama; solo
  // bloquea esas solicitudes (no sus viajes: no cambian sus plazas)
  async cancelPendingReplacements(
    manager: EntityManager,
    boarded: Pick<SeatRequest, 'id'>,
  ): Promise<void> {
    const pending = await manager.find(SeatRequest, {
      where: { replacesRequestId: boarded.id, status: 'pending' },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    for (const request of pending) {
      const trip = await this.tripLookup.findById(manager, request.tripId);
      if (trip === null) {
        continue;
      }
      assertRequestTransition(request.status, 'cancelled');
      request.status = 'cancelled';
      request.cancelledAt = new Date();
      const cancelled = await manager.save(request);
      await this.changes.record(manager, {
        type: 'request.cancelled',
        request: cancelled,
        trip,
      });
    }
  }

  private async releaseReplacedSeat(
    manager: EntityManager,
    replacedId: string,
  ): Promise<void> {
    const found = await manager.findOneBy(SeatRequest, { id: replacedId });
    if (found === null) {
      return;
    }
    // Ya bloqueado al aceptar (en orden con el nuevo): aquí no espera
    const trip = await this.tripStatus.lockTrip(manager, found.tripId);
    const request = await manager.findOneOrFail(SeatRequest, {
      where: { id: replacedId },
      lock: { mode: 'pessimistic_write' },
    });
    await this.driverDelay.releaseReplacedSeat(manager, { request, trip });
  }
}
