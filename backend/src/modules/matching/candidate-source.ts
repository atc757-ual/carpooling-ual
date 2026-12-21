import type { Point } from 'typeorm';
import type { MatchCandidate } from './compatibility';

// De dónde salen los candidatos del matching. La plataforma usa los viajes
// que admiten solicitudes (PostGIS, en el módulo de viajes); el simulador usará una copia
// en memoria con la misma interfaz, y la puntuación es la misma para los dos
export const CANDIDATE_SOURCE = Symbol('CANDIDATE_SOURCE');

export type TripDirection = 'to-campus' | 'from-campus';

export interface CandidateQuery {
  // El pasajero que busca (no se le ofrecen sus propios viajes)
  passengerId: string;
  // La dirección de fuera del campus: dónde se le recoge o se le deja
  place: Point;
  // El parking del campus elegido
  campus: Point;
  direction: TripDirection;
  // Salidas que pueden encajar (la ventana exacta la aplica la puntuación)
  departureFrom: Date;
  departureTo: Date;
  // Hacia el campus, las llegadas que pueden encajar: deja fuera, antes de
  // quedarse con los más cercanos, los viajes que no pueden llegar a tiempo
  // ni con todo su desvío (sin él, los más cercanos que llegan a otra hora
  // ocupaban los MAX_CANDIDATES y dejaban fuera a los que sí encajan)
  arrivalFrom?: Date;
  arrivalTo?: Date;
  // La hora pedida (de llegada al ir, de salida al volver): antes de quedarse
  // con los MAX_CANDIDATES, primero los más cercanos a ella
  timeTarget?: Date;
  seats: number;
}

export interface TripCandidate extends MatchCandidate {
  driverId: string;
  vehicleId: string;
  offeredSeats: number;
  driverTripCount: number;
  origin: Point;
  destination: Point;
  // Distancia de la ruta del conductor a la dirección del pasajero
  distanceKm: number;
  // Hacia el campus, a qué hora le recogería (con las recogidas ya
  // aceptadas); null al volver (todos suben en el campus)
  pickupAt: Date | null;
  // Hacia el campus en un viaje con recogida en puntos: la parada más cercana
  // a pie (ahí le recoge, a la hora de pickupAt); null en ruta y al volver
  stop: CandidateStop | null;
}

export interface CandidateStop {
  id: string;
  name: string;
  location: Point;
  walkingDistanceM: number;
}

export interface CandidateSource {
  findCandidates(query: CandidateQuery): Promise<TripCandidate[]>;
}
