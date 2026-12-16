import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, type Point, Repository } from 'typeorm';
import { isUniqueViolation } from '../../shared/database/postgres-errors';
import { Page, PageRequest } from '../../shared/pagination/page';
import type { TripsTab } from '../../shared/pagination/trips-tab-query.dto';
import { PASSENGER_TAB_STATUSES } from './passenger-request-tabs';
import type { Trip } from '../trips/entities/trip.entity';
import type { PickupPlan } from '../trips/trip-pickups.service';
import { TripLookupService } from '../trips/trip-lookup.service';
import type { TripEntryKey } from '../trips/trip-lookup.service';
import type { PassengerLeg } from '../trips/trip-viewer-access.service';
import { NotTripDriverError } from '../trips/errors/not-trip-driver.error';
import { TripAlreadyStartedError } from '../trips/errors/trip-already-started.error';
import { DetourBudgetExceededError } from '../trips/errors/detour-budget-exceeded.error';
import { TripFullError } from '../trips/errors/trip-full.error';
import { TripPickupsChangedError } from '../trips/errors/trip-pickups-changed.error';
import { TripNotInProgressError } from '../trips/errors/trip-not-in-progress.error';
import {
  isLatePassengerCancellation,
  LateCancellationsService,
} from '../trips/late-cancellations.service';
import { TripStatusService } from '../trips/trip-status.service';
import { TripsService } from '../trips/trips.service';
import { UsersService } from '../users/users.service';
import { SeatRequest } from './entities/seat-request.entity';
import { AlreadyBoardedError } from './errors/already-boarded.error';
import { CannotRequestOwnTripError } from './errors/cannot-request-own-trip.error';
import { InvalidBoardCodeError } from './errors/invalid-board-code.error';
import { InvalidRequestTransitionError } from './errors/invalid-request-transition.error';
import { NotRequestPassengerError } from './errors/not-request-passenger.error';
import { NotTripPassengerError } from './errors/not-trip-passenger.error';
import { PickupGracePeriodActiveError } from './errors/pickup-grace-period-active.error';
import { RequestAlreadyExistsError } from './errors/request-already-exists.error';
import { RequestNotFoundError } from './errors/request-not-found.error';
import { RequestingSuspendedError } from './errors/requesting-suspended.error';
import { TooManyPendingRequestsError } from './errors/too-many-pending-requests.error';
import { RequestView, RequestViewsService } from './request-views.service';
import { RequestChangesRecorder, requestPayload } from './request-changes';
import { RequestOverlapsOwnTripError } from './errors/request-overlaps-own-trip.error';
import { RequestOverlapService } from './request-overlap.service';
import { RequestReplacementService } from './request-replacement.service';
import { RequestPickupsService, samePoint } from './request-pickups.service';
import type {
  RequestPickupContext,
  ResolvedPickup,
} from './request-pickups.service';
import { MAX_OVERLAPPING_PENDING_REQUESTS } from './request-schedule';
import {
  assertRequestTransition,
  PARTICIPANT_REQUEST_STATUSES,
} from './request-status';
import { TripChangedError } from './errors/trip-changed.error';
import { EventsService } from '../../events/events.service';
import { MINUTE_MS, PICKUP_NO_SHOW_WAIT_MIN } from '../trips/trip-timing';
import { SettingsService } from '../settings/settings.service';
import { SeatsAboveLimitError } from './errors/seats-above-limit.error';

export type { RequestPickupContext } from './request-pickups.service';

// Restricción de la base de datos: una sola solicitud viva por pasajero y viaje
const ACTIVE_PER_TRIP_INDEX = 'requests_active_per_trip_idx';

// Solicitudes de plaza (RF-08 a RF-10). Para no bloquearse mutuamente
// (deadlock), TODAS las operaciones bloquean en el mismo orden: primero el
// viaje y después la solicitud, igual que la cancelación de un viaje
@Injectable()
export class RequestsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(SeatRequest)
    private readonly requestsRepository: Repository<SeatRequest>,
    private readonly tripsService: TripsService,
    private readonly tripStatus: TripStatusService,
    private readonly usersService: UsersService,
    private readonly views: RequestViewsService,
    private readonly changes: RequestChangesRecorder,
    private readonly lateCancellations: LateCancellationsService,
    private readonly overlaps: RequestOverlapService,
    private readonly eventsService: EventsService,
    private readonly tripLookup: TripLookupService,
    private readonly requestPickups: RequestPickupsService,
    private readonly settings: SettingsService,
    private readonly replacements: RequestReplacementService,
  ) {}

  // --- Pasajero

  // RF-08: pedir plaza (para él y sus compañeros) en un viaje abierto, con
  // plazas suficientes y que no sea el suyo
  async request(
    passengerId: string,
    tripId: string,
    {
      seats = 1,
      pickupContext,
      replacesRequestId,
    }: {
      seats?: number;
      pickupContext?: RequestPickupContext;
      // Plaza de un viaje con retraso que conserva hasta que acepten esta
      replacesRequestId?: string;
    } = {},
  ): Promise<RequestView> {
    const { requestingSuspendedUntil } =
      await this.lateCancellations.getRequestingStatus(passengerId);
    if (requestingSuspendedUntil !== null) {
      throw new RequestingSuspendedError(requestingSuspendedUntil);
    }
    // Las plazas que permite pedir el panel (1: solo la suya)
    const { maxSeatsPerRequest } = await this.settings.get();
    if (seats > maxSeatsPerRequest) {
      throw new SeatsAboveLimitError(seats, maxSeatsPerRequest);
    }
    const isPriority =
      await this.usersService.getPassengerPriority(passengerId);
    const pickup = pickupContext
      ? await this.preparePickup(tripId, pickupContext)
      : null;
    const { request, trip } = await this.dataSource.transaction(
      async (manager) => {
        await this.overlaps.lockPassenger(manager, passengerId);
        const trip = await this.tripStatus.lockTrip(manager, tripId);
        await this.assertCanRequest(manager, trip, {
          passengerId,
          seats,
          pickupTrip: pickup?.trip ?? null,
        });
        if (replacesRequestId !== undefined) {
          await this.replacements.assertReplaceable(manager, {
            passengerId,
            tripId,
            replacesRequestId,
          });
        }
        const created = await this.saveNew(manager, {
          tripId,
          passengerId,
          seats,
          isPriority,
          replacesRequestId: replacesRequestId ?? null,
          ...pickupColumns(pickup),
        });
        // Con la aceptación automática, al conductor se le avisa después
        if (trip.autoAccept) {
          await this.changes.recordWithoutNotice(manager, {
            type: 'request.created',
            request: created,
            trip,
          });
        } else {
          await this.changes.record(manager, {
            type: 'request.created',
            request: created,
            trip,
          });
        }
        return { request: created, trip };
      },
    );
    return trip.autoAccept
      ? this.acceptAutomatically(request, trip)
      : this.views.toView(request);
  }

  // Aceptación automática: como si la
  // aceptara el conductor; al conductor, «se ha unido a tu viaje». Si no cabe
  // (sin plazas, fuera del desvío o el viaje cambió a la vez), queda
  // pendiente y le llega como siempre, para que decida él
  private async acceptAutomatically(
    request: SeatRequest,
    trip: Trip,
  ): Promise<RequestView> {
    const notice = {
      recipientId: trip.driverId,
      tripId: trip.id,
      requestId: request.id,
    };
    try {
      const accepted = await this.accept(trip.driverId, request.id);
      await this.changes.notify(this.dataSource.manager, {
        ...notice,
        type: 'passenger_joined',
      });
      return accepted;
    } catch (error) {
      if (!isLeftPending(error)) {
        throw error;
      }
      await this.changes.notify(this.dataSource.manager, {
        ...notice,
        type: 'request_received',
      });
      return this.views.toView(request);
    }
  }

  // Dónde y a qué hora le recogerían (RequestPickupsService), con el viaje
  // leído antes de la transacción para comprobar después que no ha cambiado
  // Con el viaje ya bloqueado: que no haya cambiado desde que se calculó la
  // recogida, que admita solicitudes, que no sea suyo, que tenga plazas y que
  // el pasajero no conduzca ni tenga ya demasiadas pendientes a la misma hora
  private async assertCanRequest(
    manager: EntityManager,
    trip: Trip,
    { passengerId, seats, pickupTrip }: RequestCheck,
  ): Promise<void> {
    if (pickupTrip && !sameTripSchedule(trip, pickupTrip)) {
      throw new TripChangedError(trip.id);
    }
    this.tripStatus.assertOpenForRequests(trip);
    if (trip.driverId === passengerId) {
      throw new CannotRequestOwnTripError(trip.id);
    }
    if (trip.availableSeats < seats) {
      throw new TripFullError(trip.id);
    }
    const schedule = await this.overlaps.scheduleForTrip(manager, trip);
    const drivingAt = await this.overlaps.ownTripOverlap(manager, passengerId, {
      trip,
      durationMin: schedule.durationMin,
    });
    if (drivingAt !== undefined) {
      throw new RequestOverlapsOwnTripError(drivingAt);
    }
    const overlapping = await this.overlaps.overlappingPendingRequests(
      manager,
      { passengerId, schedule },
    );
    if (overlapping.length >= MAX_OVERLAPPING_PENDING_REQUESTS) {
      throw new TooManyPendingRequestsError();
    }
  }

  private async preparePickup(
    tripId: string,
    context: RequestPickupContext,
  ): Promise<PreparedPickup & { trip: Trip }> {
    const { trip } = await this.tripsService.getById(tripId);
    return {
      trip,
      direction: context.direction,
      ...(await this.requestPickups.resolve(trip, context)),
      ...dropoffOf(context),
    };
  }

  // El pasajero cancela antes del inicio del viaje. Si estaba aceptada,
  // devuelve la plaza (RF-10) y, a menos de 30 minutos de la salida, cuenta
  // como cancelación tardía
  async cancel(passengerId: string, requestId: string): Promise<RequestView> {
    const request = await this.dataSource.transaction(async (manager) => {
      const { trip, request } = await this.lockTripAndRequest(
        manager,
        passengerId,
        requestId,
      );
      if (request.passengerId !== passengerId) {
        throw new NotRequestPassengerError(requestId);
      }
      if (trip.status === 'in_progress' || trip.status === 'finished') {
        throw new TripAlreadyStartedError(trip.id);
      }
      assertRequestTransition(request.status, 'cancelled');

      const wasAccepted = request.status === 'accepted';
      request.status = 'cancelled';
      request.cancelledAt = new Date();
      const cancelled = await manager.save(request);
      if (wasAccepted) {
        await this.tripStatus.releaseSeat(manager, trip, request.seats);
      }
      await this.changes.record(manager, {
        type: 'request.cancelled',
        request: cancelled,
        trip,
      });
      if (isLatePassengerCancellation(trip, wasAccepted, new Date())) {
        await this.lateCancellations.recordPassengerCancellation(
          manager,
          trip,
          passengerId,
        );
      }
      return cancelled;
    });
    return this.views.toView(request);
  }

  // Mis solicitudes, las más recientes primero
  async listForPassenger(
    passengerId: string,
    page: PageRequest,
  ): Promise<Page<RequestView>> {
    const [requests, total] = await this.requestsRepository.findAndCount({
      where: { passengerId },
      order: { requestedAt: 'DESC', id: 'ASC' },
      skip: page.offset,
      take: page.limit,
    });
    return { items: await this.views.toViews(requests), total };
  }

  // Mis solicitudes de una pestaña de «Tus viajes», solo el id y la salida de
  // su viaje (para mezclarlas con mis viajes de conductor y paginar)
  async passengerTabKeys(
    passengerId: string,
    tab: TripsTab,
  ): Promise<TripEntryKey[]> {
    const rows: { id: string; departureAt: Date }[] =
      await this.requestsRepository
        .createQueryBuilder('request')
        .select('request.id', 'id')
        .addSelect(
          this.tripLookup.departureAtSql(
            this.dataSource.manager,
            'request.trip_id',
          ),
          'departureAt',
        )
        .where('request.passengerId = :passengerId', { passengerId })
        .andWhere('request.status IN (:...statuses)', {
          statuses: PASSENGER_TAB_STATUSES[tab],
        })
        .getRawMany();
    return rows.map(({ id, departureAt }) => ({
      id,
      departureAt: new Date(departureAt),
    }));
  }

  // Esas solicitudes mías, en el orden de ids
  async listViewsByIds(
    passengerId: string,
    ids: readonly string[],
  ): Promise<RequestView[]> {
    if (ids.length === 0) {
      return [];
    }
    const requests = await this.requestsRepository.findBy({
      passengerId,
      id: In([...ids]),
    });
    const byId = new Map(requests.map((request) => [request.id, request]));
    return this.views.toViews(
      ids
        .map((id) => byId.get(id))
        .filter((request): request is SeatRequest => request !== undefined),
    );
  }

  // RF-23: el pasajero abandona un viaje EN CURSO (con una incidencia, que
  // registra el módulo incidents en la misma transacción: por eso recibe el
  // manager). Se cancela su solicitud aceptada y se libera su plaza; el viaje
  // sigue en curso para los demás y, si no queda ninguno (también cuando uno
  // solo había reservado todas las plazas), termina
  async leaveInProgressTrip(
    manager: EntityManager,
    passengerId: string,
    tripId: string,
  ): Promise<SeatRequest> {
    const trip = await this.tripStatus.lockTrip(manager, tripId);
    if (trip.status !== 'in_progress') {
      throw new TripNotInProgressError(trip.id, trip.status);
    }
    const request = await manager.findOne(SeatRequest, {
      where: { tripId, passengerId, status: 'accepted' },
      lock: { mode: 'pessimistic_write' },
    });
    if (request === null) {
      throw new NotTripPassengerError(tripId);
    }
    assertRequestTransition(request.status, 'cancelled');
    request.status = 'cancelled';
    request.cancelledAt = new Date();
    const cancelled = await manager.save(request);
    await this.tripStatus.releaseSeat(manager, trip, request.seats);
    await this.changes.record(manager, {
      type: 'request.cancelled',
      request: cancelled,
      trip,
    });
    const remaining = await manager.count(SeatRequest, {
      where: { tripId, status: 'accepted' },
    });
    if (remaining === 0) {
      await this.tripsService.finishWithoutPassengers(manager, trip);
    }
    return cancelled;
  }

  // --- Conductor

  // RF-09/RF-10: aceptar resta las plazas pedidas; la primera aceptación confirma el
  // viaje. El viaje bloqueado evita vender dos veces la última plaza
  async accept(driverId: string, requestId: string): Promise<RequestView> {
    // La ruta con la recogida nueva, antes de bloquear filas (OSRM)
    const pickupPlan = await this.planPickupFor(requestId);
    const request = await this.dataSource.transaction(async (manager) => {
      const found = await manager.findOneBy(SeatRequest, { id: requestId });
      if (found === null) {
        throw new RequestNotFoundError(requestId);
      }
      await this.overlaps.lockPassenger(manager, found.passengerId);
      const candidateTrip = await this.tripLookup.findById(
        manager,
        found.tripId,
      );
      if (candidateTrip === null) {
        throw new RequestNotFoundError(requestId);
      }
      const schedule = await this.overlaps.scheduleForTrip(
        manager,
        candidateTrip,
      );
      const candidates = await this.overlaps.overlappingPendingRequests(
        manager,
        {
          passengerId: found.passengerId,
          schedule,
          excludedRequestId: requestId,
        },
      );
      // Con sustitución, también el viaje de la plaza que se suelta
      const replacedTripId = await this.replacements.replacedTripId(
        manager,
        found,
      );
      const trips = await this.overlaps.lockTripsInOrder(manager, [
        candidateTrip.id,
        ...candidates.map(({ tripId }) => tripId),
        ...(replacedTripId === null ? [] : [replacedTripId]),
      ]);
      const trip = trips.get(candidateTrip.id);
      if (trip === undefined) {
        throw new RequestNotFoundError(requestId);
      }
      const tripSchedule = await this.overlaps.scheduleForTrip(manager, trip);
      const currentOverlaps = await this.overlaps.overlappingPendingRequests(
        manager,
        {
          passengerId: found.passengerId,
          schedule: tripSchedule,
          excludedRequestId: requestId,
        },
      );
      const requests = await this.overlaps.lockRequestsById(manager, [
        requestId,
        ...currentOverlaps.map(({ requestId: overlappingId }) => overlappingId),
      ]);
      const request = requests.find(({ id }) => id === requestId);
      if (request === undefined) {
        throw new RequestNotFoundError(requestId);
      }
      this.assertIsTripDriver(driverId, trip);
      this.tripStatus.assertOpenForRequests(trip);
      if (
        trip.availableSeats < request.seats ||
        request.rejectionReason === 'trip_full'
      ) {
        throw new TripFullError(trip.id);
      }
      assertRequestTransition(request.status, 'accepted');
      // Pudo publicar un viaje propio a esa hora después de pedir la plaza
      await this.overlaps.assertPassengerNotDriving(manager, {
        request,
        trip,
        durationMin: tripSchedule.durationMin,
      });

      await this.tripStatus.reserveSeat(manager, trip, request.seats);
      if (pickupPlan !== null) {
        await this.requestPickups.applyAcceptance(manager, {
          trip,
          request,
          plan: pickupPlan,
        });
      }
      request.status = 'accepted';
      request.answeredAt = new Date();
      request.boardCode = Math.floor(1000 + Math.random() * 9000).toString();
      const accepted = await manager.save(request);
      // RF-24: la prioridad ya ha cumplido su función (tiene otro viaje)
      if (accepted.isPriority) {
        await this.usersService.clearPassengerPriority(
          manager,
          accepted.passengerId,
        );
      }
      await this.changes.record(manager, {
        type: 'request.accepted',
        request: accepted,
        trip,
      });
      return accepted;
    });
    return this.views.toView(request);
  }

  // Lo que la recogida de la solicitud añade a la ruta del viaje, o null si
  // no tiene recogida (sin punto o desde el campus) o ya no existe
  private async planPickupFor(requestId: string): Promise<PickupPlan | null> {
    const found = await this.requestsRepository.findOneBy({ id: requestId });
    const trip =
      found &&
      (await this.tripLookup.findById(this.dataSource.manager, found.tripId));
    if (!found || !trip) {
      return null;
    }
    return (await this.requestPickups.planAcceptance(found, trip)) ?? null;
  }

  // RF-09: rechazar una solicitud pendiente
  async reject(driverId: string, requestId: string): Promise<RequestView> {
    const request = await this.dataSource.transaction(async (manager) => {
      const { trip, request } = await this.lockTripAndRequest(
        manager,
        driverId,
        requestId,
      );
      this.assertIsTripDriver(driverId, trip);
      assertRequestTransition(request.status, 'rejected');

      request.status = 'rejected';
      request.answeredAt = new Date();
      const rejected = await manager.save(request);
      await this.changes.record(manager, {
        type: 'request.rejected',
        request: rejected,
        trip,
      });
      return rejected;
    });
    return this.views.toView(request);
  }

  // Validar subida del pasajero al vehículo con su código de recogida de 4 cifras
  async board(
    driverId: string,
    requestId: string,
    code: string,
  ): Promise<RequestView> {
    const request = await this.dataSource.transaction(async (manager) => {
      const { trip, request } = await this.lockTripAndRequest(
        manager,
        driverId,
        requestId,
      );
      this.assertIsTripDriver(driverId, trip);
      if (request.status !== 'accepted') {
        throw new InvalidRequestTransitionError(request.status, 'accepted');
      }
      if (request.boardedAt !== null) {
        throw new AlreadyBoardedError(requestId);
      }
      if (request.boardCode !== code) {
        throw new InvalidBoardCodeError();
      }
      request.boardedAt = new Date();
      const saved = await manager.save(request);
      await this.eventsService.record(manager, {
        type: 'request.boarded',
        sourceEntityId: saved.id,
        // v2: el estado completo, como el resto de eventos de la solicitud
        // (la v1 no llevaba estado ni plazas y el gemelo no contaba al
        // pasajero a bordo)
        payload: { requestId: saved.id, ...requestPayload(saved) },
      });
      await this.replacements.cancelPendingReplacements(manager, saved);
      return saved;
    });
    return this.views.toView(request);
  }

  // Conductor marca «No se presentó» tras esperar al menos 5 min tras la hora de recogida
  async noShow(
    driverId: string,
    requestId: string,
    now = new Date(),
  ): Promise<RequestView> {
    const request = await this.dataSource.transaction(async (manager) => {
      const { trip, request } = await this.lockTripAndRequest(
        manager,
        driverId,
        requestId,
      );
      this.assertIsTripDriver(driverId, trip);
      if (request.status !== 'accepted') {
        throw new InvalidRequestTransitionError(request.status, 'cancelled');
      }
      const pickupReference = request.pickupAt ?? trip.departureAt;
      const minWaitTime =
        pickupReference.getTime() + PICKUP_NO_SHOW_WAIT_MIN * MINUTE_MS;
      if (now.getTime() < minWaitTime) {
        const minutesLeft = Math.ceil(
          (minWaitTime - now.getTime()) / MINUTE_MS,
        );
        throw new PickupGracePeriodActiveError(minutesLeft);
      }
      assertRequestTransition(request.status, 'cancelled');
      request.status = 'cancelled';
      request.rejectionReason = 'no_show';
      request.cancelledAt = now;
      const cancelled = await manager.save(request);
      await this.tripStatus.releaseSeat(manager, trip, request.seats);
      await this.changes.record(manager, {
        type: 'request.cancelled',
        request: cancelled,
        trip,
      });
      await this.lateCancellations.recordPassengerCancellation(
        manager,
        trip,
        request.passengerId,
      );
      const remaining = await manager.count(SeatRequest, {
        where: { tripId: trip.id, status: 'accepted' },
      });
      if (remaining === 0 && trip.status === 'in_progress') {
        await this.tripsService.finishWithoutPassengers(manager, trip);
      }
      return cancelled;
    });
    return this.views.toView(request);
  }

  // Solicitudes de un viaje para su conductor: primero las prioritarias
  // (RF-24) y después por orden de llegada
  async listForTrip(
    driverId: string,
    tripId: string,
    page: PageRequest,
  ): Promise<Page<RequestView>> {
    const { trip } = await this.tripsService.getById(tripId);
    this.assertIsTripDriver(driverId, trip);
    const [requests, total] = await this.requestsRepository.findAndCount({
      where: { tripId },
      order: { isPriority: 'DESC', requestedAt: 'ASC', id: 'ASC' },
      skip: page.offset,
      take: page.limit,
    });
    return { items: await this.views.toViews(requests), total };
  }

  // Si el pasajero tuvo plaza en el viaje: aceptada, ya bajado o cancelada
  // después de aceptarse (también si se canceló el viaje). Una pendiente o
  // rechazada no cuenta
  hadSeat(tripId: string, passengerId: string): Promise<boolean> {
    return this.requestsRepository
      .createQueryBuilder('request')
      .where('request.trip_id = :tripId', { tripId })
      .andWhere('request.passenger_id = :passengerId', { passengerId })
      .andWhere(
        `(request.status IN (:...participant) OR (request.status = 'cancelled' AND request.answered_at IS NOT NULL))`,
        { participant: [...PARTICIPANT_REQUEST_STATUSES] },
      )
      .getExists();
  }

  // ¿Es pasajero aceptado del viaje? (p. ej. para ver la posición del
  // conductor durante el viaje, RF-12, o para dejar una reseña, RF-22)
  isAcceptedPassenger(
    tripId: string,
    passengerId: string,
    manager?: EntityManager,
  ): Promise<boolean> {
    const repo = manager
      ? manager.getRepository(SeatRequest)
      : this.requestsRepository;
    return repo.existsBy({
      tripId,
      passengerId,
      status: In([...PARTICIPANT_REQUEST_STATUSES]),
    });
  }

  // El trayecto del pasajero aceptado en el viaje (dónde sube y, a la vuelta,
  // dónde se baja), o null si no tiene plaza: lo que ve del viaje en vez de
  // la casa del conductor (TripViewerAccessService)
  async acceptedPassengerLeg(
    tripId: string,
    passengerId: string,
  ): Promise<PassengerLeg | null> {
    const request = await this.requestsRepository.findOneBy({
      tripId,
      passengerId,
      status: In([...PARTICIPANT_REQUEST_STATUSES]),
    });
    if (!request) {
      return null;
    }
    return {
      pickup: request.pickupLocation
        ? { point: request.pickupLocation, name: request.pickupName }
        : null,
      dropoff: request.dropoffLocation
        ? { point: request.dropoffLocation, name: request.dropoffName }
        : null,
    };
  }

  // La última solicitud de un pasajero en un viaje, en cualquier estado (o
  // null): su recogida, si ya subió y si sigue con la plaza, para el viaje
  // compartido en directo (módulo tracking). Al cancelarse el viaje, la
  // aceptada pasa a cancelada, pero se sigue viendo que el viaje terminó
  findLatestRequest(
    tripId: string,
    passengerId: string,
  ): Promise<SeatRequest | null> {
    return this.requestsRepository.findOne({
      where: { tripId, passengerId },
      order: { requestedAt: 'DESC', id: 'DESC' },
    });
  }

  // De estos viajes, en cuáles pidió plaza el usuario (en cualquier estado):
  // quien la pidió está implicado en sus incidencias (CU-12)
  async tripIdsRequestedBy(
    passengerId: string,
    tripIds: string[],
    manager?: EntityManager,
  ): Promise<Set<string>> {
    if (tripIds.length === 0) {
      return new Set();
    }
    const repo = manager
      ? manager.getRepository(SeatRequest)
      : this.requestsRepository;
    const rows = await repo.find({
      select: { tripId: true },
      where: { passengerId, tripId: In([...new Set(tripIds)]) },
    });
    return new Set(rows.map(({ tripId }) => tripId));
  }

  // Ids de los viajes donde el usuario tuvo plaza aceptada (RF-22)
  async acceptedTripIdsOfPassenger(passengerId: string): Promise<string[]> {
    const rows = await this.requestsRepository.find({
      select: { tripId: true },
      where: { passengerId, status: In([...PARTICIPANT_REQUEST_STATUSES]) },
    });
    return [...new Set(rows.map(({ tripId }) => tripId))];
  }

  // Ids de los viajes donde el pasajero ya se bajó (su plaza está cerrada):
  // puede valorar al conductor aunque el viaje siga en curso para otros
  async completedTripIdsOfPassenger(passengerId: string): Promise<string[]> {
    const rows = await this.requestsRepository.find({
      select: { tripId: true },
      where: { passengerId, status: 'completed' },
    });
    return [...new Set(rows.map(({ tripId }) => tripId))];
  }

  // ¿Se bajó ya el pasajero de este viaje? (RF-22: valora al bajarse)
  hasCompletedSeat(
    tripId: string,
    passengerId: string,
    manager: EntityManager,
  ): Promise<boolean> {
    return manager
      .getRepository(SeatRequest)
      .existsBy({ tripId, passengerId, status: 'completed' });
  }

  // Plazas ya cerradas (el pasajero se bajó) de varios viajes, en una sola
  // consulta: «viaje:pasajero». Su chat pasa a solo lectura
  async completedSeatKeys(tripIds: string[]): Promise<Set<string>> {
    const uniqueTripIds = [...new Set(tripIds)];
    if (uniqueTripIds.length === 0) {
      return new Set();
    }
    const rows = await this.requestsRepository.find({
      select: { tripId: true, passengerId: true },
      where: { tripId: In(uniqueTripIds), status: 'completed' },
    });
    return new Set(
      rows.map(({ tripId, passengerId }) => `${tripId}:${passengerId}`),
    );
  }

  // Pasajeros aceptados de varios viajes en una sola consulta (RF-22)
  async acceptedPassengersByTrip(
    tripIds: string[],
  ): Promise<Map<string, string[]>> {
    const uniqueTripIds = [...new Set(tripIds)];
    if (uniqueTripIds.length === 0) {
      return new Map();
    }
    const rows = await this.requestsRepository.find({
      select: { tripId: true, passengerId: true, requestedAt: true, id: true },
      where: {
        tripId: In(uniqueTripIds),
        status: In([...PARTICIPANT_REQUEST_STATUSES]),
      },
      order: { requestedAt: 'ASC', id: 'ASC' },
    });
    const result = new Map<string, string[]>();
    for (const { tripId, passengerId } of rows) {
      const list = result.get(tripId) ?? [];
      list.push(passengerId);
      result.set(tripId, list);
    }
    return result;
  }

  // --- Pasajero o conductor

  // Una solicitud: solo la ven su pasajero y el conductor del viaje
  async get(userId: string, requestId: string): Promise<RequestView> {
    const request = await this.requestsRepository.findOneBy({ id: requestId });
    if (request === null) {
      throw new RequestNotFoundError(requestId);
    }
    const { trip } = await this.tripsService.getById(request.tripId);
    this.assertCanSee(userId, trip, request);
    return this.views.toView(request);
  }

  // --- Internos

  // Bloquea primero el viaje y después la solicitud (el orden de siempre).
  // Quien no es ni su pasajero ni el conductor no puede saber que existe
  private async lockTripAndRequest(
    manager: EntityManager,
    userId: string,
    requestId: string,
  ): Promise<{ trip: Trip; request: SeatRequest }> {
    const found = await manager.findOneBy(SeatRequest, { id: requestId });
    if (found === null) {
      throw new RequestNotFoundError(requestId);
    }
    const trip = await this.tripStatus.lockTrip(manager, found.tripId);
    const request = await manager.findOneOrFail(SeatRequest, {
      where: { id: requestId },
      lock: { mode: 'pessimistic_write' },
    });
    this.assertCanSee(userId, trip, request);
    return { trip, request };
  }

  private assertCanSee(userId: string, trip: Trip, request: SeatRequest): void {
    if (request.passengerId !== userId && trip.driverId !== userId) {
      throw new RequestNotFoundError(request.id);
    }
  }

  private assertIsTripDriver(userId: string, trip: Trip): void {
    if (trip.driverId !== userId) {
      throw new NotTripDriverError(trip.id);
    }
  }

  private async saveNew(
    manager: EntityManager,
    values: Pick<
      SeatRequest,
      | 'tripId'
      | 'passengerId'
      | 'seats'
      | 'isPriority'
      | 'pickupLocation'
      | 'pickupName'
      | 'dropoffLocation'
      | 'dropoffName'
      | 'direction'
      | 'pickupAt'
      | 'stopId'
      | 'replacesRequestId'
    >,
  ): Promise<SeatRequest> {
    try {
      return await manager.save(manager.create(SeatRequest, values));
    } catch (error) {
      if (isUniqueViolation(error, ACTIVE_PER_TRIP_INDEX)) {
        throw new RequestAlreadyExistsError(values.tripId);
      }
      throw error;
    }
  }
}

interface RequestCheck {
  passengerId: string;
  seats: number;
  // El viaje con el que se calculó la recogida (null si no hay recogida)
  pickupTrip: Trip | null;
}

// La recogida resuelta, con el sentido y, en la vuelta, la bajada
type PreparedPickup = ResolvedPickup & {
  direction: RequestPickupContext['direction'];
  dropoffLocation?: Point;
  dropoffName?: string;
};

// La bajada solo cuenta en la vuelta del campus (en la ida se baja en él)
export function dropoffOf(
  context: RequestPickupContext,
): Pick<PreparedPickup, 'dropoffLocation' | 'dropoffName'> {
  if (
    context.direction !== 'from-campus' ||
    context.dropoffLocation === undefined ||
    context.dropoffName === undefined
  ) {
    return {};
  }
  return {
    dropoffLocation: context.dropoffLocation,
    dropoffName: context.dropoffName,
  };
}

// Las columnas de la recogida (todas null si el pasajero no elige punto)
function pickupColumns(pickup: PreparedPickup | null) {
  return {
    pickupLocation: pickup?.location ?? null,
    pickupName: pickup?.name ?? null,
    dropoffLocation: pickup?.dropoffLocation ?? null,
    dropoffName: pickup?.dropoffName ?? null,
    direction: pickup?.direction ?? null,
    pickupAt: pickup?.pickupAt ?? null,
    stopId: pickup?.stopId ?? null,
  };
}

function sameTripSchedule(first: Trip, second: Trip): boolean {
  return (
    first.departureAt.getTime() === second.departureAt.getTime() &&
    samePoint(first.origin, second.origin)
  );
}

// Lo que deja pendiente una solicitud con aceptación automática (no son
// fallos: lo decide el conductor)
function isLeftPending(error: unknown): boolean {
  return (
    error instanceof DetourBudgetExceededError ||
    error instanceof TripFullError ||
    error instanceof TripPickupsChangedError ||
    error instanceof TripChangedError
  );
}
