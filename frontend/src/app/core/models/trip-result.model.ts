// Un viaje que encaja con la búsqueda del pasajero (resultados de Buscar)

// Los viajes hechos y la valoración aún no los da la API (reputación,
// RF-22): sin ellos no se muestran
import { TripDirection } from './trip-search.model';
import { TravelPreferences } from './travel-preferences.model';

export interface TripDriver {
  // Para ver sus valoraciones (sin él, la nota no se puede pulsar)
  id?: string;
  name: string;
  avatarKey: string | null;
  preferences?: TravelPreferences;
  tripCount?: number;
  // De 0 a 5
  rating?: number;
  isEmailVerified: boolean;
}

export interface TripResult {
  id: string;
  direction: TripDirection;
  // ISO 8601, para ordenar correctamente aunque la llegada pase de día
  arrivalAt: string;
  // HH:MM
  departureTime: string;
  arrivalTime: string;
  origin: string;
  destination: string;
  driver: TripDriver;
  freeSeats: number;
  // Las que ofreció al publicar: con una libre, «Única plaza» o «Última plaza»
  offeredSeats?: number;
  // Minutos que puede salir tarde (su conductor sigue en otro viaje)
  expectedDelayMin?: number;
  // Sin viajes en el rango de la búsqueda: cuánto se sale de él, en minutos
  // (negativo: antes)
  minutesOutsideRange?: number;
  // Si llega a (o sale de) otro parking que el buscado: su nombre
  otherParking?: string;
  // Minutos que se desvía el conductor para recoger al pasajero
  pickupDetourMinutes: number;
  // Dirección elegida por el pasajero; ya forma parte del estado de búsqueda
  passengerStop: string;
  // Hacia el campus, la hora a la que le recogería (HH:MM)
  pickupTime?: string;
  // Si el conductor recoge en paradas: la parada donde le recoge
  pickupStop?: { id: string; name: string; walkingDistanceM: number };
  // Sin la matrícula: solo la ve quien tiene la plaza aceptada (en su solicitud)
  vehicle?: { brand: string | null; model: string | null; color: string | null };
}
