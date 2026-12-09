import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import type { Point } from 'typeorm';
import { TripPickup } from './entities/trip-pickup.entity';
import { TripStop } from './entities/trip-stop.entity';
import { TripRoute } from './entities/trip-route.entity';
import type { Trip } from './entities/trip.entity';
import { OsrmClient } from './osrm.client';
import { bestPickupOrder, MAX_ORDERED_PICKUPS } from './pickup-plan';
import { estimateRoute, estimateRouteVia } from './route-plan';
import type { RoutePlan } from './route-plan';

const ESTIMATE_RETRY_MS = 5 * 60_000;

// La ruta sin recogidas, del origen al destino: con su duración se mide el
// desvío gastado y con sus km, el CO₂ ahorrado
export type DirectRoute = Pick<RoutePlan, 'durationMin' | 'distanceKm'>;

// La directa guardada; si aún no hay ruta guardada, la del plan (sin
// recogidas, la directa es la misma ruta)
export function directRouteOf(
  saved: Pick<TripRoute, 'directDurationMin' | 'directDistanceKm'> | null,
  plan: DirectRoute,
): DirectRoute {
  return saved === null
    ? { durationMin: plan.durationMin, distanceKm: plan.distanceKm }
    : {
        durationMin: saved.directDurationMin,
        distanceKm: saved.directDistanceKm,
      };
}

// Rutas de los viajes (RF-12). Se calculan con OSRM; si no responde, se
// estiman (plan B del análisis de riesgos, cap. 13): publicar un viaje nunca
// falla por culpa del motor de rutas
@Injectable()
export class TripRoutesService {
  private readonly logger = new Logger(TripRoutesService.name);

  constructor(
    @InjectRepository(TripRoute)
    private readonly routesRepository: Repository<TripRoute>,
    private readonly osrmClient: OsrmClient,
  ) {}

  // Calcula la ruta. Se llama ANTES de abrir la transacción del viaje: así no
  // hay filas bloqueadas mientras se espera a la red
  async plan(origin: Point, destination: Point): Promise<RoutePlan> {
    try {
      return await this.osrmClient.route(origin, destination);
    } catch (error) {
      this.logger.warn(
        `Estimating the route: ${error instanceof Error ? error.message : String(error)}`,
      );
      return estimateRoute(origin, destination);
    }
  }

  // Las recogidas en el orden con menos minutos de conducción (PR D del
  // gemelo): se prueban todos los órdenes con una sola matriz de OSRM. Llegan
  // en el orden a lo largo de la ruta, que se queda si OSRM no responde o si
  // ningún otro ahorra tiempo
  async fastestPickupOrder<T extends { location: Point }>(
    origin: Point,
    pickups: readonly T[],
    destination: Point,
  ): Promise<T[]> {
    if (pickups.length < 2 || pickups.length > MAX_ORDERED_PICKUPS) {
      return [...pickups];
    }
    let matrixMin: number[][];
    try {
      matrixMin = await this.osrmClient.durationMatrixMin([
        origin,
        ...pickups.map(({ location }) => location),
        destination,
      ]);
    } catch (error) {
      // Es solo una mejora: como planVia, aceptar una plaza nunca falla por el
      // motor de rutas. Se registra y se queda el orden a lo largo de la ruta
      this.logger.warn(
        `Keeping the pickup order: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [...pickups];
    }
    const { order, savedMin } = bestPickupOrder(matrixMin);
    if (savedMin > 0) {
      this.logger.log(
        `Pickup order improved by ${savedMin.toFixed(1)} min (${pickups.length} pickups)`,
      );
    }
    return order.map((index) => pickups[index]);
  }

  // Minutos que tarda la ruta pasando por una parada (recoger o dejar a un
  // pasajero); sin OSRM, la suma de los dos tramos estimados
  async planDurationVia(
    origin: Point,
    stop: Point,
    destination: Point,
  ): Promise<number> {
    try {
      const plan = await this.osrmClient.route(origin, destination, [stop]);
      return plan.durationMin;
    } catch (error) {
      this.logger.warn(
        `Estimating the route via a stop: ${error instanceof Error ? error.message : String(error)}`,
      );
      return (
        estimateRoute(origin, stop).durationMin +
        estimateRoute(stop, destination).durationMin
      );
    }
  }

  // La ruta pasando por las recogidas en orden y los minutos de cada tramo;
  // sin OSRM, la suma de los tramos estimados (en línea recta)
  async planVia(
    origin: Point,
    via: readonly Point[],
    destination: Point,
  ): Promise<{ route: RoutePlan; legsMin: number[] }> {
    try {
      return await this.osrmClient.routeWithLegs(origin, destination, via);
    } catch (error) {
      this.logger.warn(
        `Estimating the route via the pickups: ${error instanceof Error ? error.message : String(error)}`,
      );
      return estimateRouteVia([origin, ...via, destination]);
    }
  }

  // Guarda (o sustituye) la ruta del viaje, en la transacción del viaje. Sin
  // recogidas, la ruta directa es la misma
  async save(
    manager: EntityManager,
    {
      tripId,
      plan,
      direct = plan,
    }: { tripId: string; plan: RoutePlan; direct?: DirectRoute },
  ): Promise<void> {
    await manager.save(
      manager.create(TripRoute, { tripId, ...plan, ...directColumns(direct) }),
    );
  }

  // La ruta del viaje. Si falta o es estimada (OSRM no respondió al
  // publicar), se vuelve a pedir a OSRM y se guarda; si sigue sin responder,
  // se guarda (o se mantiene) la estimada. Una estimada se reintenta como mucho
  // cada 5 minutos, para no esperar a OSRM en cada consulta mientras esté caído
  async getForTrip(
    trip: Pick<Trip, 'id' | 'origin' | 'destination'>,
    now = new Date(),
  ): Promise<TripRoute> {
    const saved = await this.routesRepository.findOneBy({ tripId: trip.id });
    if (saved !== null && !isRetryDue(saved, now)) {
      return saved;
    }
    // Con paradas (recogida en puntos), la ruta pasa por todas; con recogidas
    // aceptadas, por ellas. La directa (la del CO₂ evitado) es sin ellas: aquí
    // la guardada falta o es estimada, así que se pide aparte a OSRM (no se
    // toma la que pasa por las paradas, que exageraría la distancia)
    const via = await this.viaPoints(trip.id);
    const direct = await this.plan(trip.origin, trip.destination);
    const plan =
      via.length === 0
        ? direct
        : (await this.planVia(trip.origin, via, trip.destination)).route;
    await this.routesRepository.upsert(
      { tripId: trip.id, ...plan, ...directColumns(direct) },
      ['tripId'],
    );
    return this.routesRepository.findOneByOrFail({ tripId: trip.id });
  }

  private async viaPoints(tripId: string): Promise<Point[]> {
    const { manager } = this.routesRepository;
    const stops = await manager.find(TripStop, {
      where: { tripId },
      order: { position: 'ASC' },
    });
    if (stops.length > 0) {
      return stops.map(({ location }) => location);
    }
    const pickups = await manager.find(TripPickup, {
      where: { tripId },
      order: { position: 'ASC' },
    });
    return pickups.map(({ location }) => location);
  }
}

// Las columnas de la ruta directa en la tabla routes
function directColumns(
  direct: DirectRoute,
): Pick<TripRoute, 'directDurationMin' | 'directDistanceKm'> {
  return {
    directDurationMin: direct.durationMin,
    directDistanceKm: direct.distanceKm,
  };
}

// Solo las estimadas, y pasado el plazo desde el último intento
function isRetryDue(route: TripRoute, now: Date): boolean {
  return (
    route.source === 'estimated' &&
    now.getTime() - route.updatedAt.getTime() >= ESTIMATE_RETRY_MS
  );
}
