import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Point } from 'typeorm';
import type {
  CandidateQuery,
  CandidateStop,
  CandidateSource,
  TripCandidate,
} from '../matching/candidate-source';
import { TripPickupsService } from './trip-pickups.service';
import { TripRoutesService } from './trip-routes.service';
import type { TripPickupMode } from './entities/trip.entity';
import { MINUTE_MS, PICKUP_RADIUS_M, WALK_RADIUS_M } from './trip-timing';

// La ruta del conductor tiene que pasar cerca de la dirección del pasajero
// (PICKUP_RADIUS_M, en trip-timing.ts: la usa también la simulación), y su
// extremo del campus, a menos de 1 km del parking elegido (el campus mide
// ~1 km: cualquier parking cercano le sirve)
export { PICKUP_RADIUS_M } from './trip-timing';
export const CAMPUS_RADIUS_M = 1000;
// Solo los más cercanos pasan a calcular el desvío con OSRM (una petición
// por candidato)
export const MAX_CANDIDATES = 10;
// Id provisional de la recogida del pasajero que busca, al planificar
export const CANDIDATE_PICKUP_ID = 'candidate';

interface CandidateRow {
  id: string;
  driver_id: string;
  vehicle_id: string;
  departure_at: Date;
  offered_seats: number;
  available_seats: number;
  driver_trip_count: number;
  max_detour_min: number;
  duration_min: number;
  direct_duration_min: number;
  origin: Point;
  destination: Point;
  distance_km: number;
  pickup_mode: TripPickupMode;
  stop_id: string | null;
  stop_name: string | null;
  stop_location: Point | null;
  stop_distance_m: number | null;
}

// Candidatos del matching en la plataforma (CandidateSource): los viajes
// publicados o confirmados del mismo sentido, con plazas y salida en la ventana,
// cuyo extremo del campus está cerca del parking elegido y cuya ruta pasa cerca de
// la dirección del pasajero. Un solo filtro en PostGIS y, para los más
// cercanos, el desvío de recoger o dejar al pasajero (OSRM, o estimado)
@Injectable()
export class TripCandidatesService implements CandidateSource {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tripRoutesService: TripRoutesService,
    private readonly tripPickups: TripPickupsService,
  ) {}

  async findCandidates(query: CandidateQuery): Promise<TripCandidate[]> {
    const rows = await this.findNearbyTrips(query);
    return Promise.all(
      rows.map(async (row) => {
        const { detourMin, pickupAt } =
          query.direction === 'to-campus'
            ? await this.pickupDetour(row, query.place)
            : await this.dropOffDetour(row, query.place);
        return {
          tripId: row.id,
          driverId: row.driver_id,
          vehicleId: row.vehicle_id,
          offeredSeats: row.offered_seats,
          driverTripCount: row.driver_trip_count,
          departureAt: new Date(row.departure_at),
          // Hacia el campus el desvío es el total del viaje: se suma a la
          // ruta directa (la actual ya lleva las recogidas aceptadas)
          durationMin:
            query.direction === 'to-campus'
              ? row.direct_duration_min
              : row.duration_min,
          detourMin,
          maxDetourMin: row.max_detour_min,
          pickupAt,
          stop: toCandidateStop(row),
          availableSeats: row.available_seats,
          origin: row.origin,
          destination: row.destination,
          distanceKm: Math.round(row.distance_km * 100) / 100,
        };
      }),
    );
  }

  // Hacia el campus: el desvío de todo el viaje con las recogidas ya
  // aceptadas y la del pasajero (con sus paradas), y a qué hora le recogería.
  // La puntuación lo compara con el presupuesto total (max_detour_min)
  private async pickupDetour(
    row: CandidateRow,
    place: Point,
  ): Promise<{ detourMin: number; pickupAt: Date | null }> {
    const plan = await this.tripPickups.planWith(
      {
        id: row.id,
        origin: row.origin,
        destination: row.destination,
        departureAt: new Date(row.departure_at),
        maxDetourMin: row.max_detour_min,
        pickupMode: row.pickup_mode,
      },
      row.stop_id !== null && row.stop_location !== null
        ? {
            id: CANDIDATE_PICKUP_ID,
            location: row.stop_location,
            stopId: row.stop_id,
          }
        : { id: CANDIDATE_PICKUP_ID, location: place },
      null,
    );
    const pickup = plan.pickups.find(
      ({ requestId }) => requestId === CANDIDATE_PICKUP_ID,
    );
    return {
      detourMin: plan.usedDetourMin,
      pickupAt: pickup
        ? new Date(
            new Date(row.departure_at).getTime() +
              pickup.etaOffsetMin * MINUTE_MS,
          )
        : null,
    };
  }

  // Desde el campus todos suben allí; el desvío es el de dejar al pasajero
  // (las bajadas por pasajero llegarán con el «modo retorno»)
  private async dropOffDetour(
    row: CandidateRow,
    place: Point,
  ): Promise<{ detourMin: number; pickupAt: Date | null }> {
    const durationVia = await this.tripRoutesService.planDurationVia(
      row.origin,
      place,
      row.destination,
    );
    return {
      detourMin: Math.max(0, durationVia - row.duration_min),
      pickupAt: null,
    };
  }

  private findNearbyTrips(query: CandidateQuery): Promise<CandidateRow[]> {
    const [placeLon, placeLat] = query.place.coordinates;
    const [campusLon, campusLat] = query.campus.coordinates;
    return this.dataSource.query<CandidateRow[]>(
      `WITH input AS (
         SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography AS place,
                ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography AS campus
       )
       SELECT t.id, t.driver_id, t.vehicle_id, t.departure_at,
              t.offered_seats, t.available_seats,
              (SELECT COUNT(*)::int FROM trips completed
               WHERE completed.driver_id = t.driver_id AND completed.status = 'finished')
                AS driver_trip_count,
              t.max_detour_min, r.duration_min, r.direct_duration_min,
              ST_AsGeoJSON(t.origin)::json AS origin,
              ST_AsGeoJSON(t.destination)::json AS destination,
              t.pickup_mode,
              s.id AS stop_id, s.name AS stop_name,
              ST_AsGeoJSON(s.location)::json AS stop_location,
              round(s.distance_m)::int AS stop_distance_m,
              COALESCE(s.distance_m, ST_Distance(r.geometry, input.place))
                / 1000 AS distance_km
       FROM trips t
       JOIN routes r ON r.trip_id = t.id
       CROSS JOIN input
       -- Al ir en un viaje con paradas: la más cercana a pie del pasajero
       LEFT JOIN LATERAL (
         SELECT ts.id, ts.name, ts.location,
                ST_Distance(ts.location, input.place) AS distance_m
         FROM trip_stops ts
         WHERE $9 AND t.pickup_mode = 'stops' AND ts.trip_id = t.id
           AND ST_DWithin(ts.location, input.place, $13)
         ORDER BY distance_m, ts.position
         LIMIT 1
       ) s ON true
       -- Los que admiten solicitudes (assertOpenForRequests): confirmado es con
       -- la primera plaza aceptada, y puede quedar sitio
       WHERE t.status IN ('published', 'confirmed')
         AND t.driver_id <> $5
         AND t.available_seats >= $6
         AND t.departure_at BETWEEN $7 AND $8
         -- Hacia el campus: que pueda llegar en la ventana. Llega entre la
         -- salida más la ruta directa y eso más todo su desvío
         AND ($14::timestamptz IS NULL OR (
               t.departure_at + make_interval(mins => r.direct_duration_min)
                 <= $15::timestamptz
               AND t.departure_at
                 + make_interval(mins => r.direct_duration_min + t.max_detour_min)
                 >= $14::timestamptz))
         -- Al ir, el campus es el destino del viaje; al volver, el origen
         AND ST_DWithin(
               CASE WHEN $9 THEN t.destination ELSE t.origin END,
               input.campus, $10)
         -- Al ir, con paradas: una a menos de WALK_RADIUS_M a pie; en ruta,
         -- lo que el conductor se aparta de su ruta (max_detour_m)
         AND CASE WHEN $9 AND t.pickup_mode = 'stops' THEN s.id IS NOT NULL
             ELSE ST_DWithin(r.geometry, input.place,
                    CASE WHEN $9 THEN COALESCE(t.max_detour_m, $11) ELSE $11 END)
             END
       -- Primero los más cercanos a la hora pedida (la llegada al ir, la
       -- salida al volver); después, los más cercanos en distancia
       ORDER BY CASE WHEN $16::timestamptz IS NULL THEN 0
                WHEN $9 THEN abs(extract(epoch FROM
                       t.departure_at + make_interval(mins => r.direct_duration_min)
                       - $16::timestamptz))
                ELSE abs(extract(epoch FROM t.departure_at - $16::timestamptz))
                END,
                distance_km, t.departure_at
       LIMIT $12`,
      [
        placeLon,
        placeLat,
        campusLon,
        campusLat,
        query.passengerId,
        query.seats,
        query.departureFrom,
        query.departureTo,
        query.direction === 'to-campus',
        CAMPUS_RADIUS_M,
        PICKUP_RADIUS_M,
        MAX_CANDIDATES,
        WALK_RADIUS_M,
        query.arrivalFrom ?? null,
        query.arrivalTo ?? null,
        query.timeTarget ?? null,
      ],
    );
  }
}

function toCandidateStop(row: CandidateRow): CandidateStop | null {
  if (row.stop_id === null || row.stop_location === null) {
    return null;
  }
  return {
    id: row.stop_id,
    name: row.stop_name ?? '',
    location: row.stop_location,
    walkingDistanceM: row.stop_distance_m ?? 0,
  };
}
