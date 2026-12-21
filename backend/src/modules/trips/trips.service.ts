import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, LessThan, Repository } from 'typeorm';
import type { Point } from 'typeorm';
import { Page, PageRequest } from '../../shared/pagination/page';
import { EMPTY_TRAVEL_PREFERENCES } from '../users/travel-preferences';
import type { TravelPreferences } from '../users/travel-preferences';
import { UsersService } from '../users/users.service';
import { VehiclesService } from '../users/vehicles.service';
import type { VehicleRecognitionDetails } from '../users/vehicles.service';
import { TripRoute } from './entities/trip-route.entity';
import { Trip } from './entities/trip.entity';
import type { TripPickupMode } from './entities/trip.entity';
import { DepartureInThePastError } from './errors/departure-in-the-past.error';
import { DepartureTooSoonError } from './errors/departure-too-soon.error';
import { DriverDeclarationRequiredError } from './errors/driver-declaration-required.error';
import { DriverNotReadyError } from './errors/driver-not-ready.error';
import { SeatsExceedCapacityError } from './errors/seats-exceed-capacity.error';
import { VehicleDeclarationRequiredError } from './errors/vehicle-declaration-required.error';
import { TripAlreadyStartedError } from './errors/trip-already-started.error';
import { TripNotEditableError } from './errors/trip-not-editable.error';
import { TripNotFoundError } from './errors/trip-not-found.error';
import { TripNotInProgressError } from './errors/trip-not-in-progress.error';
import { TripNotStartableYetError } from './errors/trip-not-startable-yet.error';
import {
  isLateDriverCancellation,
  LateCancellationsService,
} from './late-cancellations.service';
import { PublishingLimitsService } from './publishing-limits.service';
import type { RoutePlan } from './route-plan';
import { staleLocalities } from './trip-location-privacy';
import { TripRoutesService } from './trip-routes.service';
import { TripStatusService } from './trip-status.service';
import { orderPickups } from './pickup-plan';
import { TripStopsService } from './trip-stops.service';
import { TripPickupsService } from './trip-pickups.service';
import type {
  PublishedRoute,
  StopInput,
  TripStopView,
} from './trip-stops.service';
import { asReturnLeg, toReturnTripInput } from './return-trip';
import type { ReturnTripInput } from './return-trip';
import { SettingsService } from '../settings/settings.service';
import { MultiDayPublishingDisabledError } from './errors/multi-day-publishing-disabled.error';
import {
  asRepeatDate,
  assertRepeatDates,
  moveToSeriesDate,
} from './trip-series';
import {
  DEFAULT_MAX_DETOUR_M,
  detourBudgetMin,
  MIN_DEPARTURE_LEAD_MIN,
  MINUTE_MS,
  resolveDeparture,
  START_WINDOW_MIN,
  UNSTARTED_TRIP_CANCEL_WINDOW_MIN,
} from './trip-timing';

// La salida, con al menos 30 minutos de antelación (si ya pasó, manda
// DEPARTURE_IN_THE_PAST, que se comprueba antes)
function assertDepartureLead(departureAt: Date): void {
  if (departureAt.getTime() - Date.now() < MIN_DEPARTURE_LEAD_MIN * MINUTE_MS) {
    throw new DepartureTooSoonError(departureAt, MIN_DEPARTURE_LEAD_MIN);
  }
}

export interface TripInput {
  vehicleId: string;
  origin: Point;
  destination: Point;
  departureAt: Date;
  offeredSeats: number;
  maxDetourMin?: number;
  // Aceptación automática de las solicitudes que caben
  autoAccept?: boolean;
  // Cómo recoge: en ruta (con los metros que se aparta) o en sus paradas
  pickupMode?: TripPickupMode;
  maxDetourM?: number;
  stops?: StopInput[];
  originName?: string;
  destinationName?: string;
  // La población de cada extremo: lo que ve quien no tiene plaza
  originLocality?: string;
  destinationLocality?: string;
}

// Al publicar, la hora puede ser la de salida o la de llegada (una de las
// dos): con la llegada, la salida se calcula con la ruta (departureForArrival)
type PublishTripInput = Omit<TripInput, 'departureAt'> & {
  departureAt?: Date;
  arrivalAt?: Date;
  // Ida y vuelta en un solo flujo: la vuelta, con su hora y sus plazas
  returnTrip?: ReturnTripInput;
  // Los otros días en que se publica igual (AAAA-MM-DD, en España)
  repeatDates?: string[];
};

// Un día más de una serie: su viaje y, si la hay, su vuelta
interface RepeatedTrip {
  date: string;
  tripId: string;
  returnTripId: string | null;
}

// Modificación parcial: solo los campos que cambian
type TripChanges = Partial<TripInput>;

// Un viaje con el perfil público de su conductor (lo que ve un pasajero)
export interface TripView {
  trip: Trip;
  driverName: string;
  driverAvatarKey: string | null;
  driverPreferences: TravelPreferences;
  driverTripCount: number;
  driverRating: number | null;
  vehicle: VehicleRecognitionDetails | null;
  // Origen y destino redondeados para quien no tiene plaza
  // (TripViewerAccessService); sin el campo, son los exactos
  isLocationApproximate?: boolean;
  // Al publicar la ida y la vuelta a la vez, la vuelta
  returnTripId?: string | null;
  // Al publicar varios días a la vez, los demás
  repeatedTrips?: RepeatedTrip[];
  // Recogida en puntos: sus paradas (lugares públicos, siempre exactas)
  stops: TripStopView[];
}

// Un viaje con su ruta (RF-12)
export interface TripRouteView {
  trip: Trip;
  route: TripRoute;
  // Minutos parado en las recogidas, que suma la llegada estimada
  stopTimeMin: number;
  // Sin el trazado para quien no tiene plaza (TripViewerAccessService)
  isGeometryHidden?: boolean;
}

// Viajes (RF-04, RF-05, RF-11): las operaciones del usuario. Los cambios de
// estado, los eventos (outbox, RNF-08) y las plazas los hace TripStatusService
@Injectable()
export class TripsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Trip)
    private readonly tripsRepository: Repository<Trip>,
    private readonly usersService: UsersService,
    private readonly vehiclesService: VehiclesService,
    private readonly tripStatus: TripStatusService,
    private readonly tripRoutes: TripRoutesService,
    private readonly lateCancellations: LateCancellationsService,
    private readonly publishingLimits: PublishingLimitsService,
    private readonly tripStops: TripStopsService,
    private readonly tripPickups: TripPickupsService,
    private readonly settings: SettingsService,
  ) {}

  // RF-04: publicar un viaje. Antes, RF-21: el conductor debe estar listo y
  // no tener la publicación suspendida por cancelaciones tardías; la salida,
  // con al menos 30 minutos de antelación. Con la hora de llegada, la salida se
  // calcula con la ruta y el desvío máximo
  async publish(
    driverId: string,
    publishInput: PublishTripInput,
  ): Promise<TripView> {
    const readiness = await this.usersService.getDriverReadiness(driverId);
    if (!readiness.isReady) {
      throw new DriverNotReadyError(readiness);
    }
    await this.lateCancellations.assertCanPublish(driverId);
    // RF-12: la ruta se calcula antes de la transacción (sin bloquear filas
    // mientras se espera a OSRM) y se guarda con el viaje. Va antes de validar
    // la salida porque, con la llegada, depende de ella
    const {
      arrivalAt,
      departureAt,
      stops,
      returnTrip,
      repeatDates = [],
      ...fields
    } = publishInput;
    const published = await this.tripStops.planRoute({ ...fields, stops });
    // El desvío máximo lo calcula el sistema (plazas y metros, o paradas)
    const maxDetourMin = budgetOf(fields, published);
    const input: TripInput = {
      ...fields,
      maxDetourMin,
      departureAt: resolveDeparture(
        { departureAt, arrivalAt },
        published.route.durationMin,
        maxDetourMin,
      ),
    };
    await this.assertValidTrip(driverId, input);
    assertDepartureLead(input.departureAt);
    await this.assertCanRepeat(input.departureAt, repeatDates);
    // La vuelta, si se publica a la vez: sus reglas se comprueban igual y lo
    // que falle se dice como de la vuelta (RETURN_TRIP_REJECTED)
    const returnLeg = returnTrip
      ? await asReturnLeg(() =>
          this.planReturnLeg(driverId, toReturnTripInput(input, returnTrip)),
        )
      : null;

    // Todos en la misma transacción (la ida, la vuelta y los demás días): o
    // se publican todos o ninguno
    const [trip, returned, repeatedTrips] = await this.dataSource.transaction(
      async (manager) => {
        const saved = await this.saveNew(manager, {
          driverId,
          input,
          published,
        });
        const savedReturn = returnLeg
          ? await asReturnLeg(() =>
              this.saveNew(manager, {
                driverId,
                input: returnLeg.input,
                published: returnLeg.route,
              }),
            )
          : null;
        const repeated = await repeatDates.reduce<Promise<RepeatedTrip[]>>(
          (chain, date) =>
            chain.then(async (done) => [
              ...done,
              await asRepeatDate(date, () =>
                this.saveRepeat(manager, driverId, {
                  date,
                  first: { input, route: published },
                  returnLeg,
                }),
              ),
            ]),
          Promise.resolve([]),
        );
        return [saved, savedReturn, repeated] as const;
      },
    );
    return {
      ...(await this.toView(trip)),
      returnTripId: returned?.id ?? null,
      repeatedTrips,
    };
  }

  // Publicar varios días a la vez: solo con el ajuste encendido y con días
  // válidos (después del primero y hasta un mes desde hoy)
  private async assertCanRepeat(
    departureAt: Date,
    dates: readonly string[],
  ): Promise<void> {
    if (dates.length === 0) {
      return;
    }
    if (!(await this.settings.get()).multiDayPublishing) {
      throw new MultiDayPublishingDisabledError();
    }
    assertRepeatDates(departureAt, dates, new Date());
  }

  // El mismo viaje (y su vuelta) otro día de la serie, a la misma hora y con
  // la misma ruta; con las reglas de cada día (máximo diario y sin cruzarse)
  private async saveRepeat(
    manager: EntityManager,
    driverId: string,
    repeat: {
      date: string;
      first: { input: TripInput; route: PublishedRoute };
      returnLeg: { input: TripInput; route: PublishedRoute } | null;
    },
  ): Promise<RepeatedTrip> {
    const { date, first, returnLeg } = repeat;
    const firstDeparture = first.input.departureAt;
    const trip = await this.saveNew(manager, {
      driverId,
      input: {
        ...first.input,
        departureAt: moveToSeriesDate(firstDeparture, firstDeparture, date),
      },
      published: first.route,
    });
    const returned = returnLeg
      ? await asReturnLeg(() =>
          this.saveNew(manager, {
            driverId,
            input: {
              ...returnLeg.input,
              departureAt: moveToSeriesDate(
                returnLeg.input.departureAt,
                firstDeparture,
                date,
              ),
            },
            published: returnLeg.route,
          }),
        )
      : null;
    return { date, tripId: trip.id, returnTripId: returned?.id ?? null };
  }

  private async planReturnLeg(
    driverId: string,
    input: TripInput,
  ): Promise<{ input: TripInput; route: PublishedRoute }> {
    const route = await this.tripStops.planRoute(input);
    const withBudget = { ...input, maxDetourMin: budgetOf(input, route) };
    await this.assertValidTrip(driverId, withBudget);
    assertDepartureLead(input.departureAt);
    return { input: withBudget, route };
  }

  // Guarda un viaje nuevo con su ruta, sus paradas y su evento, sin cruzarse
  // con otro de sus viajes y sin pasar del máximo diario (también con la ida
  // que se acaba de guardar en la misma transacción)
  private async saveNew(
    manager: EntityManager,
    {
      driverId,
      input,
      published,
    }: { driverId: string; input: TripInput; published: PublishedRoute },
  ): Promise<Trip> {
    const maxDetourMin = input.maxDetourMin ?? budgetOf(input, published);
    await this.publishingLimits.assertCanSchedule(manager, {
      driverId,
      departureAt: input.departureAt,
      durationMin: published.route.durationMin,
      maxDetourMin,
    });
    const saved = await manager.save(
      manager.create(Trip, {
        ...input,
        driverId,
        maxDetourMin,
        // En puntos no se aparta de la ruta: sin metros
        maxDetourM:
          input.pickupMode === 'stops'
            ? null
            : (input.maxDetourM ?? DEFAULT_MAX_DETOUR_M),
        availableSeats: input.offeredSeats,
      }),
    );
    await this.tripRoutes.save(manager, {
      tripId: saved.id,
      plan: published.route,
      direct: published.direct,
    });
    await this.tripStops.save(manager, saved.id, published.stops);
    await this.tripStatus.recordEvent(manager, 'trip.published', saved);
    return saved;
  }

  // Cualquier usuario autenticado puede ver un viaje (los pasajeros los
  // encuentran al buscar): se muestra el nombre del conductor, no sus datos
  async getById(tripId: string): Promise<TripView> {
    const trip = await this.tripsRepository.findOneBy({ id: tripId });
    if (trip === null) {
      throw new TripNotFoundError(tripId);
    }
    return this.toView(trip);
  }

  // RF-12: la ruta de un viaje, con el viaje (para el estado y la llegada
  // estimada). La ve quien puede ver el viaje
  async getRoute(tripId: string): Promise<TripRouteView> {
    const { trip } = await this.getById(tripId);
    const [route, stopTimeMin] = await Promise.all([
      this.tripRoutes.getForTrip(trip),
      this.tripPickups.stopTimeMin(trip),
    ]);
    return { trip, route, stopTimeMin };
  }

  // Previsualización de la ruta antes de publicar
  // Con paradas, la ruta pasa por ellas en el orden en que las encuentra
  // (como al publicar), para que lo que se ve antes sea lo que se guarda
  async planRoute(
    origin: Point,
    destination: Point,
    via: readonly Point[] = [],
  ): Promise<RoutePlan> {
    const direct = await this.tripRoutes.plan(origin, destination);
    if (via.length === 0) {
      return direct;
    }
    const ordered = orderPickups(
      direct.geometry,
      via.map((location, index) => ({ id: String(index), location })),
    );
    const { route } = await this.tripRoutes.planVia(
      origin,
      ordered.map(({ location }) => location),
      destination,
    );
    return route;
  }

  // Viajes del conductor, del de salida más próxima al más lejano
  async listByDriver(
    driverId: string,
    page: PageRequest,
  ): Promise<Page<TripView>> {
    const [trips, total] = await this.tripsRepository.findAndCount({
      where: { driverId },
      order: { departureAt: 'ASC', id: 'ASC' },
      skip: page.offset,
      take: page.limit,
    });
    return { items: await this.toDriverViews(driverId, trips), total };
  }

  // Esos viajes suyos, en el orden de ids (una página de «Tus viajes», que
  // mezcla los dos papeles)
  async listDriverViewsByIds(
    driverId: string,
    ids: readonly string[],
  ): Promise<TripView[]> {
    if (ids.length === 0) {
      return [];
    }
    const trips = await this.tripsRepository.findBy({
      driverId,
      id: In([...ids]),
    });
    const byId = new Map(trips.map((trip) => [trip.id, trip]));
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((trip): trip is Trip => trip !== undefined);
    return this.toDriverViews(driverId, ordered);
  }

  // Cada viaje del conductor con su perfil, sus vehículos y sus paradas (cada
  // dato en una sola consulta para todos)
  private async toDriverViews(
    driverId: string,
    trips: Trip[],
  ): Promise<TripView[]> {
    const { firstName, avatarKey, preferences, ratings } =
      await this.usersService.getSummary(driverId);
    const [driverTripCount, vehicles, stops] = await Promise.all([
      this.getDriverTripCount(driverId),
      this.vehiclesService.getRecognitionDetails(
        trips.map(({ vehicleId }) => vehicleId),
      ),
      this.tripStops.getForTrips(trips),
    ]);
    return trips.map((trip) =>
      this.toViewWithProfile(trip, {
        driverName: firstName,
        driverAvatarKey: avatarKey,
        driverPreferences: preferences,
        driverTripCount,
        driverRating: ratings.driver.averageRating,
        vehicle: vehicles.get(trip.vehicleId) ?? null,
        stops: stops.get(trip.id) ?? [],
      }),
    );
  }

  // RF-05: modificar, solo su conductor y solo mientras está publicado (aún
  // sin pasajeros aceptados, por eso las plazas disponibles = las ofertadas)
  async update(
    driverId: string,
    tripId: string,
    requested: TripChanges,
  ): Promise<TripView> {
    const route = await this.planChangedRoute(tripId, requested);
    const trip = await this.dataSource.transaction(async (manager) => {
      const current = await this.tripStatus.lockOwnTrip(
        manager,
        driverId,
        tripId,
      );
      if (current.status !== 'published') {
        throw new TripNotEditableError(current.id, current.status);
      }
      // Con otras plazas u otros metros, el desvío máximo se recalcula
      const changes = {
        ...requested,
        ...changedBudget(current, requested),
        ...staleLocalities(requested),
      };
      await this.assertValidTrip(driverId, { ...current, ...changes });
      this.tripStops.assertChangesFit(current, changes);
      // La antelación solo cuenta si se mueve la salida: cambiar las plazas de
      // un viaje que sale pronto sigue permitido
      if (changes.departureAt !== undefined) {
        assertDepartureLead(changes.departureAt);
      }
      // Moverlo, alargar la ruta o el desvío puede cruzarlo con otro viaje
      if (
        changes.departureAt !== undefined ||
        changes.maxDetourMin !== undefined ||
        route !== null
      ) {
        const { durationMin } =
          route ?? (await this.tripRoutes.getForTrip(current));
        await this.publishingLimits.assertCanSchedule(manager, {
          driverId,
          departureAt: changes.departureAt ?? current.departureAt,
          durationMin,
          maxDetourMin: changes.maxDetourMin ?? current.maxDetourMin,
          excludeTripId: current.id,
        });
      }

      Object.assign(current, changes);
      current.availableSeats = current.offeredSeats;
      if (route !== null) {
        await this.tripRoutes.save(manager, {
          tripId: current.id,
          plan: route,
        });
      }
      return this.tripStatus.saveWithEvent(manager, current);
    });
    return this.toView(trip);
  }

  // RF-05: cancelar antes del inicio. Durante el viaje exige una incidencia
  // (RF-23), que llegará con su propio flujo
  async cancel(driverId: string, tripId: string): Promise<TripView> {
    const trip = await this.dataSource.transaction(async (manager) => {
      const current = await this.tripStatus.lockOwnTrip(
        manager,
        driverId,
        tripId,
      );
      if (current.status === 'in_progress') {
        throw new TripAlreadyStartedError(current.id);
      }
      // Con pasajeros y a menos de 20 minutos, se registra como tardía (cuenta
      // para suspender la publicación)
      const isLate = isLateDriverCancellation(current, new Date());
      // Avisa a los suscriptores: las solicitudes se cancelan con el viaje
      const cancelled = await this.tripStatus.changeStatus(
        manager,
        current,
        'cancelled',
      );
      if (isLate) {
        await this.lateCancellations.recordDriverCancellation(
          manager,
          cancelled,
        );
      }
      return cancelled;
    });
    return this.toView(trip);
  }

  // Cancelar automáticamente viajes no iniciados tras UNSTARTED_TRIP_CANCEL_WINDOW_MIN (10 min)
  async cancelUnstartedTrips(now = new Date()): Promise<number> {
    const threshold = new Date(
      now.getTime() - UNSTARTED_TRIP_CANCEL_WINDOW_MIN * MINUTE_MS,
    );

    const candidates = await this.tripsRepository.find({
      where: [
        { status: 'published', departureAt: LessThan(threshold) },
        { status: 'confirmed', departureAt: LessThan(threshold) },
      ],
      select: { id: true, driverId: true },
    });

    if (candidates.length === 0) {
      return 0;
    }

    let cancelledCount = 0;
    for (const candidate of candidates) {
      const cancelPromise = this.dataSource.transaction(async (manager) => {
        const trip = await manager.findOne(Trip, {
          where: { id: candidate.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (
          !trip ||
          (trip.status !== 'published' && trip.status !== 'confirmed') ||
          trip.departureAt > threshold
        ) {
          return;
        }

        const wasConfirmed = trip.status === 'confirmed';
        const cancelled = await this.tripStatus.changeStatus(
          manager,
          trip,
          'cancelled',
        );
        if (wasConfirmed) {
          await this.lateCancellations.recordDriverCancellation(
            manager,
            cancelled,
          );
        }
        cancelledCount++;
      });
      await cancelPromise; // NOSONAR: procesar viajes candidatos de forma secuencial
    }

    return cancelledCount;
  }

  // RF-11: iniciar. Solo un viaje confirmado (con pasajeros), desde 10 minutos
  // antes de su salida, con las declaraciones del conductor y del vehículo al
  // día (RF-21). El vehículo pasa a "en viaje" y las solicitudes
  // pendientes se rechazan (las rechaza su módulo al recibir el aviso)
  async start(driverId: string, tripId: string): Promise<TripView> {
    const trip = await this.dataSource.transaction(async (manager) => {
      const current = await this.tripStatus.lockOwnTrip(
        manager,
        driverId,
        tripId,
      );
      const minutesToDeparture =
        (current.departureAt.getTime() - Date.now()) / MINUTE_MS;
      if (minutesToDeparture > START_WINDOW_MIN) {
        throw new TripNotStartableYetError(
          current.id,
          current.departureAt,
          START_WINDOW_MIN,
        );
      }
      await this.confirmDeclarations(current);
      await this.vehiclesService.markOnTrip(manager, current.vehicleId);
      return this.tripStatus.changeStatus(manager, current, 'in_progress');
    });
    return this.toView(trip);
  }

  // RF-11: finalizar un viaje en curso. El vehículo vuelve a estar disponible;
  // las solicitudes aceptadas terminan con el viaje sin cambiar de estado. Con
  // la posición del conductor, guarda a cuántos metros del destino terminó
  async finish(
    driverId: string,
    tripId: string,
    position?: Point,
  ): Promise<TripView> {
    const trip = await this.dataSource.transaction(async (manager) => {
      const current = await this.tripStatus.lockOwnTrip(
        manager,
        driverId,
        tripId,
      );
      current.finishDistanceM = position
        ? await distanceToDestination(manager, tripId, position)
        : null;
      current.finishedBy = 'driver';
      const finished = await this.tripStatus.changeStatus(
        manager,
        current,
        'finished',
      );
      await this.vehiclesService.markAvailable(manager, current.vehicleId);
      return finished;
    });
    return this.toView(trip);
  }

  // RF-23: el último pasajero se ha bajado de un viaje EN CURSO (con su
  // incidencia, en la misma transacción): el viaje termina y el conductor
  // queda libre, como al finalizarlo. Quien llama ya tiene el viaje bloqueado
  async finishWithoutPassengers(
    manager: EntityManager,
    trip: Trip,
  ): Promise<Trip> {
    trip.finishedBy = 'passengers';
    const finished = await this.tripStatus.changeStatus(
      manager,
      trip,
      'finished',
    );
    await this.vehiclesService.markAvailable(manager, trip.vehicleId);
    return finished;
  }

  // RF-23: el conductor cancela DURANTE el viaje (con una incidencia, que
  // registra el módulo incidents en la misma transacción: por eso recibe el
  // manager). El vehículo vuelve a estar disponible, para que pueda publicar
  // otros viajes; las solicitudes reaccionan al aviso de cambio de estado
  async cancelInProgress(
    manager: EntityManager,
    driverId: string,
    tripId: string,
  ): Promise<Trip> {
    const trip = await this.tripStatus.lockOwnTrip(manager, driverId, tripId);
    if (trip.status !== 'in_progress') {
      throw new TripNotInProgressError(trip.id, trip.status);
    }
    const cancelled = await this.tripStatus.changeStatus(
      manager,
      trip,
      'cancelled',
    );
    await this.vehiclesService.markAvailable(manager, trip.vehicleId);
    return cancelled;
  }

  // RF-12: si cambia el origen o el destino, la nueva ruta (antes de la
  // transacción, como al publicar); si no, null y se conserva la que tenía
  private async planChangedRoute(
    tripId: string,
    changes: TripChanges,
  ): Promise<RoutePlan | null> {
    if (changes.origin === undefined && changes.destination === undefined) {
      return null;
    }
    const { trip } = await this.getById(tripId);
    return this.tripRoutes.plan(
      changes.origin ?? trip.origin,
      changes.destination ?? trip.destination,
    );
  }

  // El viaje con el perfil público de su conductor
  private async toView(trip: Trip): Promise<TripView> {
    const [profiles, driverTripCount, vehicles, stops] = await Promise.all([
      this.usersService.getPublicProfiles([trip.driverId]),
      this.getDriverTripCount(trip.driverId),
      this.vehiclesService.getRecognitionDetails([trip.vehicleId]),
      this.tripStops.getForTrips([trip]),
    ]);
    const profile = profiles.get(trip.driverId);
    return {
      trip,
      driverName: profile?.name ?? '',
      driverAvatarKey: profile?.avatarKey ?? null,
      driverPreferences: profile?.preferences ?? EMPTY_TRAVEL_PREFERENCES,
      driverTripCount,
      driverRating: profile?.driverRating ?? null,
      vehicle: vehicles.get(trip.vehicleId) ?? null,
      stops: stops.get(trip.id) ?? [],
    };
  }

  private getDriverTripCount(driverId: string): Promise<number> {
    return this.tripsRepository.countBy({ driverId, status: 'finished' });
  }

  // Varios viajes por id en una sola consulta (para las listas de reseñas, RF-22)
  async getByIds(tripIds: string[]): Promise<Map<string, Trip>> {
    const uniqueIds = [...new Set(tripIds)];
    if (uniqueIds.length === 0) {
      return new Map();
    }
    const trips = await this.tripsRepository.find({
      where: { id: In(uniqueIds) },
    });
    return new Map(trips.map((trip) => [trip.id, trip]));
  }

  // Viajes terminados dentro de la ventana de reseñas en los que el usuario
  // participó como conductor o como pasajero aceptado (RF-22)
  async findFinishedSinceForParticipant(
    userId: string,
    acceptedTripIds: string[],
    finishedSince: Date,
  ): Promise<Trip[]> {
    const qb = this.tripsRepository
      .createQueryBuilder('trip')
      .where('trip.status = :status', { status: 'finished' })
      .andWhere('COALESCE(trip.finishedAt, trip.updatedAt) > :finishedSince', {
        finishedSince,
      });
    if (acceptedTripIds.length > 0) {
      qb.andWhere(
        '(trip.driverId = :userId OR trip.id IN (:...acceptedTripIds))',
        { userId, acceptedTripIds },
      );
    } else {
      qb.andWhere('trip.driverId = :userId', { userId });
    }
    return qb
      .orderBy('COALESCE(trip.finishedAt, trip.updatedAt)', 'DESC')
      .addOrderBy('trip.id', 'ASC')
      .getMany();
  }

  // Viajes con chat de un participante (conductor o pasajero aceptado): los
  // confirmados o en curso y los terminados o cancelados desde esa fecha. Del
  // que se movió más recientemente al que menos
  async findChatTripsForParticipant(
    userId: string,
    acceptedTripIds: string[],
    endedSince: Date,
  ): Promise<Trip[]> {
    const qb = this.tripsRepository.createQueryBuilder('trip').where(
      `(trip.status IN ('confirmed', 'in_progress')
          OR (trip.status IN ('finished', 'cancelled') AND trip.updatedAt > :endedSince))`,
      { endedSince },
    );
    if (acceptedTripIds.length > 0) {
      qb.andWhere(
        '(trip.driverId = :userId OR trip.id IN (:...acceptedTripIds))',
        { userId, acceptedTripIds },
      );
    } else {
      qb.andWhere('trip.driverId = :userId', { userId });
    }
    return qb
      .orderBy('trip.updatedAt', 'DESC')
      .addOrderBy('trip.id', 'ASC')
      .getMany();
  }

  private toViewWithProfile(
    trip: Trip,
    profile: Omit<TripView, 'trip'>,
  ): TripView {
    return { trip, ...profile };
  }

  // RF-21: al iniciar, el conductor confirma que sigue cumpliendo sus
  // declaraciones y el viaje guarda sus versiones (también trip.started).
  // Caducadas (más de un año) o cambiadas de forma importante, hay que
  // aceptarlas antes
  private async confirmDeclarations(trip: Trip): Promise<void> {
    const [driverVersion, vehicleVersion] = await Promise.all([
      this.usersService.driverDeclarationVersion(trip.driverId),
      this.vehiclesService.declarationVersion(trip.driverId, trip.vehicleId),
    ]);
    if (driverVersion === null) {
      throw new DriverDeclarationRequiredError(trip.driverId);
    }
    if (vehicleVersion === null) {
      throw new VehicleDeclarationRequiredError(trip.vehicleId);
    }
    trip.driverDeclarationVersion = driverVersion;
    trip.vehicleDeclarationVersion = vehicleVersion;
  }

  // Reglas comunes de publicar y modificar: vehículo suyo, activo y con su
  // declaración (seguro e ITV) al día, plazas dentro de su capacidad y salida
  // en el futuro
  private async assertValidTrip(
    driverId: string,
    trip: Pick<TripInput, 'vehicleId' | 'offeredSeats' | 'departureAt'>,
  ): Promise<void> {
    const vehicle = await this.vehiclesService.getOwn(driverId, trip.vehicleId);
    if (!(await this.vehiclesService.isDeclared(driverId, vehicle.id))) {
      throw new VehicleDeclarationRequiredError(vehicle.id);
    }
    if (trip.offeredSeats > vehicle.capacity) {
      throw new SeatsExceedCapacityError(trip.offeredSeats, vehicle.capacity);
    }
    if (trip.departureAt.getTime() <= Date.now()) {
      throw new DepartureInThePastError(trip.departureAt);
    }
  }
}

// Metros (sobre el elipsoide, con PostGIS) entre un punto y el destino del viaje
async function distanceToDestination(
  manager: EntityManager,
  tripId: string,
  position: Point,
): Promise<number> {
  const [longitude, latitude] = position.coordinates;
  const [row] = await manager.query<{ meters: number }[]>(
    `SELECT ROUND(ST_Distance(
              destination,
              ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography
            ))::int AS meters
       FROM trips
      WHERE id = $1`,
    [tripId, longitude, latitude],
  );
  return row.meters;
}

// El desvío máximo de un viaje (detourBudgetMin) con su ruta ya planificada
function budgetOf(
  trip: Pick<TripInput, 'pickupMode' | 'offeredSeats' | 'maxDetourM'>,
  published: PublishedRoute,
): number {
  return detourBudgetMin({
    isStops: trip.pickupMode === 'stops',
    offeredSeats: trip.offeredSeats,
    maxDetourM: trip.maxDetourM,
    routeDetourMin: published.routeDetourMin,
    stopCount: published.stops.length,
  });
}

// Recogiendo en ruta, el desvío máximo depende de las plazas y de los metros:
// si cambia alguno, el nuevo (en paradas solo depende de ellas, que no cambian)
function changedBudget(
  current: Pick<Trip, 'pickupMode' | 'offeredSeats' | 'maxDetourM'>,
  changes: TripChanges,
): Pick<TripChanges, 'maxDetourMin'> {
  if (
    current.pickupMode === 'stops' ||
    (changes.offeredSeats === undefined && changes.maxDetourM === undefined)
  ) {
    return {};
  }
  return {
    maxDetourMin: detourBudgetMin({
      isStops: false,
      offeredSeats: changes.offeredSeats ?? current.offeredSeats,
      maxDetourM: changes.maxDetourM ?? current.maxDetourM,
      routeDetourMin: 0,
      stopCount: 0,
    }),
  };
}
