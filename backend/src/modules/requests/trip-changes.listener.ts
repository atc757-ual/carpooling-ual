import { Injectable, OnModuleInit } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { NotificationsService } from '../notifications/notifications.service';
import type { Trip } from '../trips/entities/trip.entity';
import { TripLookupService } from '../trips/trip-lookup.service';
import { TripStatusService } from '../trips/trip-status.service';
import { TripVehiclesService } from '../trips/trip-vehicles.service';
import { AccountHasActiveTripsError } from '../users/errors/account-has-active-trips.error';
import { UsersService } from '../users/users.service';
import { SeatRequest } from './entities/seat-request.entity';
import { RequestChangesRecorder } from './request-changes';
import { RequestOverlapService } from './request-overlap.service';
import { RequestDropOffService } from './request-drop-off.service';
import {
  assertRequestTransition,
  LIVE_REQUEST_STATUSES,
  PARTICIPANT_REQUEST_STATUSES,
  TRIP_CANCELLED_REASON,
} from './request-status';
import type { RequestStatus } from './request-status';

// Qué les pasa a las solicitudes cuando cambia su viaje o cuando un usuario
// elimina su cuenta. Patrón observador: se suscribe a los cambios de estado de
// los viajes y a la desactivación de usuarios, y reacciona dentro de su misma
// transacción (trips y users no conocen este módulo):
// - viaje cancelado: se cancelan sus solicitudes vivas; si estaba EN CURSO,
//   sus pasajeros aceptados reciben prioridad (RF-24: perdieron el viaje sin
//   elegirlo)
// - viaje iniciado: se rechazan las pendientes (ya nadie podrá aceptarlas, y
//   así el pasajero sabe al momento que debe buscar otro viaje) y los
//   aceptados reciben el aviso de que el conductor va de camino
// - cuenta eliminada: bloquea si tiene viajes sin terminar como conductor o
//   plazas aceptadas como pasajero, y cancela sus solicitudes pendientes con
//   sus eventos y avisos
@Injectable()
export class TripChangesListener implements OnModuleInit {
  constructor(
    private readonly tripStatus: TripStatusService,
    private readonly usersService: UsersService,
    private readonly changes: RequestChangesRecorder,
    private readonly notificationsService: NotificationsService,
    private readonly overlaps: RequestOverlapService,
    private readonly tripLookup: TripLookupService,
    private readonly dropOffs: RequestDropOffService,
    private readonly tripVehicles: TripVehiclesService,
  ) {}

  onModuleInit(): void {
    this.tripStatus.onTripStatusChanged(async (manager, { trip, from, to }) => {
      if (to === 'cancelled') {
        const affectedPassengers =
          from === 'in_progress'
            ? await this.acceptedPassengersOf(manager, trip.id)
            : [];
        await this.closeRequestsOfTrip(manager, {
          trip,
          statuses: LIVE_REQUEST_STATUSES,
          to: 'cancelled',
        });
        await this.usersService.grantPassengerPriority(
          manager,
          affectedPassengers,
        );
      }
      if (to === 'in_progress') {
        await this.closeRequestsOfTrip(manager, {
          trip,
          statuses: ['pending'],
          to: 'rejected',
        });
        await this.notifyAcceptedPassengers(manager, trip, 'trip_started');
      }
      if (to === 'finished') {
        await this.closeSeatsAndRequestReviews(manager, trip);
      }
    });

    // El conductor pasa el viaje a otro coche: sus pasajeros deben saberlo
    this.tripVehicles.onTripVehicleChanged((manager, { trip }) =>
      this.notifyAcceptedPassengers(manager, trip, 'trip_vehicle_changed'),
    );

    this.usersService.onUserDeactivating((manager, userId) =>
      this.handleUserDeactivating(manager, userId),
    );
    // La misma comprobación antes de enviar el código de la baja
    this.usersService.onDeactivationCheck((manager, userId) =>
      this.assertNoActiveTrips(manager, userId),
    );
  }

  private async handleUserDeactivating(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    await this.overlaps.lockPassenger(manager, userId);
    await this.assertNoActiveTrips(manager, userId);
    await this.cancelPendingRequestsOf(manager, userId);
  }

  // Sin viajes sin terminar como conductor ni plazas aceptadas como pasajero
  private async assertNoActiveTrips(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    if (await this.tripLookup.hasActiveAsDriver(manager, userId)) {
      throw new AccountHasActiveTripsError();
    }

    // Sus plazas aceptadas, y trips dice si alguno de esos viajes sigue sin
    // terminar (este módulo no consulta sus tablas)
    const accepted = await manager.find(SeatRequest, {
      where: { passengerId: userId, status: 'accepted' },
      select: { tripId: true },
    });
    const acceptedTripIds = accepted.map(({ tripId }) => tripId);
    if (await this.tripLookup.anyActive(manager, acceptedTripIds)) {
      throw new AccountHasActiveTripsError();
    }
  }

  private async cancelPendingRequestsOf(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    const pending = await manager.find(SeatRequest, {
      where: { passengerId: userId, status: 'pending' },
      order: { id: 'ASC' },
    });
    if (pending.length === 0) {
      return;
    }

    const trips = await this.overlaps.lockTripsInOrder(
      manager,
      pending.map(({ tripId }) => tripId),
    );
    const lockedRequests = await this.overlaps.lockRequestsById(
      manager,
      pending.map(({ id }) => id),
    );

    for (const request of lockedRequests) {
      if (request.status !== 'pending') {
        continue;
      }
      const trip = trips.get(request.tripId);
      if (trip === undefined) {
        continue;
      }
      assertRequestTransition(request.status, 'cancelled');
      request.status = 'cancelled';
      request.cancelledAt = new Date();
      const savePromise = manager.save(request);
      const closed = await savePromise; // NOSONAR: dentro de la misma transacción
      const recordPromise = this.changes.record(manager, {
        type: 'request.cancelled',
        request: closed,
        trip,
      });
      await recordPromise; // NOSONAR: dentro de la misma transacción
    }
  }

  // Un aviso del viaje a cada pasajero aceptado, con su solicitud (el
  // conductor va de camino o ha cambiado de coche)
  private async notifyAcceptedPassengers(
    manager: EntityManager,
    trip: Trip,
    type: 'trip_started' | 'trip_vehicle_changed',
  ): Promise<void> {
    const accepted = await manager.find(SeatRequest, {
      where: { tripId: trip.id, status: 'accepted' },
    });
    await Promise.all(
      accepted.map((request) =>
        this.notificationsService.notify(manager, [request.passengerId], {
          type,
          tripId: trip.id,
          requestId: request.id,
        }),
      ),
    );
  }

  // Al terminar un viaje, las plazas que siguen abiertas se cierran (cada
  // pasajero recibe «Tu viaje ha terminado» para valorar al conductor) y, si
  // alguien viajó, se avisa al conductor para que valore a sus pasajeros (RF-22)
  private async closeSeatsAndRequestReviews(
    manager: EntityManager,
    trip: Trip,
  ): Promise<void> {
    await this.dropOffs.closeOpenSeats(
      manager,
      trip,
      trip.finishedBy === 'system' ? 'system' : 'driver',
    );
    const travelled = await manager.count(SeatRequest, {
      where: { tripId: trip.id, status: In([...PARTICIPANT_REQUEST_STATUSES]) },
    });
    if (travelled === 0) {
      return;
    }
    await this.notificationsService.notify(manager, [trip.driverId], {
      type: 'review_requested',
      tripId: trip.id,
    });
  }

  // Pasajeros con la solicitud aceptada en el viaje
  private async acceptedPassengersOf(
    manager: EntityManager,
    tripId: string,
  ): Promise<string[]> {
    const accepted = await manager.find(SeatRequest, {
      where: { tripId, status: 'accepted' },
    });
    return accepted.map(({ passengerId }) => passengerId);
  }

  // Cierra de golpe las solicitudes del viaje que estén en esos estados, cada
  // una por su máquina de estados, con su evento y el aviso a su pasajero. Las
  // plazas no se tocan: el viaje ya está cancelado o en curso
  private async closeRequestsOfTrip(
    manager: EntityManager,
    {
      trip,
      statuses,
      to,
    }: {
      trip: Trip;
      statuses: readonly RequestStatus[];
      to: 'cancelled' | 'rejected';
    },
  ): Promise<void> {
    const requests = await manager.find(SeatRequest, {
      where: { tripId: trip.id, status: In([...statuses]) },
    });
    await Promise.all(
      requests.map(async (request) => {
        assertRequestTransition(request.status, to);
        request.status = to;
        if (to === 'cancelled') {
          request.cancelledAt = new Date();
          // Por qué: la canceló el viaje, no el pasajero (así puede pedir
          // que le busquemos otro, POST /api/requests/{id}/relocation)
          request.rejectionReason = TRIP_CANCELLED_REASON;
        } else {
          request.answeredAt = new Date();
        }
        const closed = await manager.save(request);
        await this.changes.record(manager, {
          type: to === 'cancelled' ? 'request.cancelled' : 'request.rejected',
          request: closed,
          trip,
        });
      }),
    );
  }
}
