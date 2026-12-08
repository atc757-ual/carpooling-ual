import { Injectable } from '@nestjs/common';
import type { Point } from 'typeorm';
import { CampusParkingsService } from '../places/campus-parkings.service';
import type { Trip } from './entities/trip.entity';
import { passengerRoute } from './passenger-route';
import { approximatePoint } from './trip-location-privacy';
import type { TripRouteView, TripView } from './trips.service';

// Quién pide el viaje desde la app. Ser administrador no cuenta: en la app
// ve lo mismo que cualquier pasajero; los datos exactos, en el panel
// (/admin/...), que no pasa por aquí
export interface TripViewer {
  id: string;
}

// Un lugar del viaje: el punto y su nombre
export interface TripPlace {
  point: Point;
  name: string | null;
}

// El trayecto de un pasajero con plaza: dónde sube y, a la vuelta del
// campus, dónde se baja (null en la ida y en las solicitudes anteriores)
export interface PassengerLeg {
  pickup: TripPlace | null;
  dropoff: TripPlace | null;
}

// El trayecto del usuario en el viaje, si tiene plaza (si no, null)
type PassengerLegLookup = (
  tripId: string,
  userId: string,
) => Promise<PassengerLeg | null>;

// Un extremo del viaje: el punto, cómo lo llamó el conductor y su población
interface TripEndpoint extends TripPlace {
  locality: string | null;
}

// Un extremo tal como lo ve quien no es el conductor
interface ShownPlace extends TripPlace {
  isApproximate: boolean;
}

// Un extremo a menos de esta distancia de un parking del campus es ese
// parking: un lugar público (el mismo radio que usa el panel para «en uso»)
export const CAMPUS_PARKING_RADIUS_METERS = 75;

// Los extremos del viaje son datos personales (suelen ser la casa del
// conductor), y solo los ve exactos el conductor (los administradores, en el
// panel). Los parkings del campus se muestran siempre tal cual. El pasajero
// con plaza ve su trayecto: en vez de la casa del conductor, su recogida (al
// ir) o su bajada (al volver), y el trazado solo entre las dos. El resto
// (p. ej. quien busca viaje), el punto redondeado a unos 500 m, la población
// en vez de la calle y sin el trazado
@Injectable()
export class TripViewerAccessService {
  private readonly legLookups: PassengerLegLookup[] = [];

  constructor(private readonly campusParkings: CampusParkingsService) {}

  // Patrón observador: las solicitudes de plaza dicen el trayecto de cada
  // pasajero aceptado sin que trips dependa de ellas
  onPassengerLeg(lookup: PassengerLegLookup): void {
    this.legLookups.push(lookup);
  }

  async tripFor(view: TripView, viewer: TripViewer): Promise<TripView> {
    if (view.trip.driverId === viewer.id) {
      return view;
    }
    const { origin, destination } = await this.shownEnds(view.trip, viewer);
    return {
      ...view,
      trip: {
        ...view.trip,
        origin: origin.point,
        originName: origin.name,
        destination: destination.point,
        destinationName: destination.name,
      },
      isLocationApproximate: origin.isApproximate || destination.isApproximate,
    };
  }

  // Los nombres de la salida y la llegada tal como los ve este usuario: para
  // los textos de otros módulos (correos, chat, valoraciones, incidencias,
  // soporte, viaje compartido), con la misma regla que el viaje
  async namesFor(
    trip: Trip,
    viewerId: string,
  ): Promise<{ originName: string | null; destinationName: string | null }> {
    if (trip.driverId === viewerId) {
      return {
        originName: trip.originName,
        destinationName: trip.destinationName,
      };
    }
    const { origin, destination } = await this.shownEnds(trip, {
      id: viewerId,
    });
    return { originName: origin.name, destinationName: destination.name };
  }

  async routeFor(
    view: TripRouteView,
    viewer: TripViewer,
  ): Promise<TripRouteView> {
    if (view.trip.driverId === viewer.id) {
      return view;
    }
    const leg = await this.legOf(view.trip, viewer);
    if (!leg) {
      return { ...view, isGeometryHidden: true };
    }
    const [isOriginCampus, isDestinationCampus] = await Promise.all([
      this.isCampus(view.trip.origin),
      this.isCampus(view.trip.destination),
    ]);
    const from = isOriginCampus ? undefined : leg.pickup?.point;
    const to = isDestinationCampus ? undefined : leg.dropoff?.point;
    // Sin su punto en el extremo del conductor (solicitudes anteriores a la
    // bajada), sin trazado: nunca desde o hasta la casa del conductor
    if ((!isOriginCampus && !from) || (!isDestinationCampus && !to)) {
      return { ...view, isGeometryHidden: true };
    }
    return {
      ...view,
      route: {
        ...view.route,
        geometry: passengerRoute(view.route.geometry, {
          from: from?.coordinates,
          to: to?.coordinates,
        }),
      },
    };
  }

  // Los dos extremos para quien no es el conductor
  private async shownEnds(
    trip: Trip,
    viewer: TripViewer,
  ): Promise<{ origin: ShownPlace; destination: ShownPlace }> {
    const leg = await this.legOf(trip, viewer);
    const [origin, destination] = await Promise.all([
      this.shownPlace(originOf(trip), leg?.pickup ?? null),
      this.shownPlace(destinationOf(trip), leg?.dropoff ?? null),
    ]);
    return { origin, destination };
  }

  private async legOf(
    trip: Trip,
    viewer: TripViewer,
  ): Promise<PassengerLeg | null> {
    const legs = await Promise.all(
      this.legLookups.map((lookup) => lookup(trip.id, viewer.id)),
    );
    return legs.find((leg) => leg !== null) ?? null;
  }

  // Un extremo para quien no es el conductor: los parkings del campus, tal
  // cual; si tiene plaza, su recogida o su bajada en vez del sitio del
  // conductor; si no (o sin ese punto), el punto redondeado y la población
  // (la zona, no la calle; sin población, los viajes anteriores, sin nombre)
  private async shownPlace(
    endpoint: TripEndpoint,
    passengerPlace: TripPlace | null,
  ): Promise<ShownPlace> {
    if (await this.isCampus(endpoint.point)) {
      return {
        point: endpoint.point,
        name: endpoint.name,
        isApproximate: false,
      };
    }
    if (passengerPlace) {
      return { ...passengerPlace, isApproximate: false };
    }
    return {
      point: approximatePoint(endpoint.point),
      name: endpoint.locality,
      isApproximate: true,
    };
  }

  private isCampus(point: Point): Promise<boolean> {
    return this.campusParkings.isNearAny(point, CAMPUS_PARKING_RADIUS_METERS);
  }
}

function originOf(trip: Trip): TripEndpoint {
  return {
    point: trip.origin,
    name: trip.originName,
    locality: trip.originLocality,
  };
}

function destinationOf(trip: Trip): TripEndpoint {
  return {
    point: trip.destination,
    name: trip.destinationName,
    locality: trip.destinationLocality,
  };
}
