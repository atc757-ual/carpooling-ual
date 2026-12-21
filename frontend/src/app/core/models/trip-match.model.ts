import { GeoPoint } from './place.model';
import { TripDirection } from './trip-search.model';
import { TravelPreferences } from './travel-preferences.model';

// Cuerpo de POST /api/trips/search (matching)
export interface TripSearchRequest {
  place: GeoPoint;
  parkingId: string;
  direction: TripDirection;
  // Llegada al campus (al ir) o salida (al volver), en ISO 8601
  desiredAt: string;
  marginMin?: number;
  // El rango de horas (sustituye a marginMin)
  rangeMin?: number;
  seats: number;
}

// Un viaje compatible (recurso TripMatch de la API), del más compatible al
// menos
export interface TripMatch {
  id: string;
  driver: {
    id: string;
    name: string;
    avatarKey: string | null;
    preferences?: TravelPreferences;
    tripCount: number;
    rating: number | null;
  };
  departureAt: string;
  // Llegada con el desvío para recoger o dejar al pasajero
  arrivalAt: string;
  availableSeats: number;
  // Las que ofreció el conductor al publicar
  offeredSeats: number;
  detourMin: number;
  // Hacia el campus, a qué hora le recogería (ISO 8601); null al volver
  pickupAt: string | null;
  // Si el conductor recoge en paradas: la más cercana, donde le recoge
  stop: TripMatchStop | null;
  // Diferencia con la hora deseada, en minutos (negativa si es antes)
  timeDifferenceMin: number;
  // De 0 a 1
  score: number;
  // Minutos que puede salir tarde porque su conductor sigue en otro viaje
  // (según el gemelo vivo); null si no se espera retraso
  expectedDelayMin: number | null;
  // Sin viajes en el rango: cuánto se sale de él (negativo: antes); null si
  // está dentro o la búsqueda no tiene rango
  minutesOutsideRange?: number | null;
  // El parking al que llega (al ir) o del que sale (al volver): puede no ser
  // el buscado; null si ya no hay uno activo en ese punto
  campusParking?: { id: string; name: string } | null;
  vehicle: { brand: string | null; model: string | null; color: string | null };
}

export interface TripMatchStop {
  id: string;
  name: string;
  location: GeoPoint;
  // En línea recta desde la dirección buscada
  walkingDistanceM: number;
}
