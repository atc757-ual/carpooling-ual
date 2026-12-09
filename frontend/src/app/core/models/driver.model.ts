import { GeoPoint } from './place.model';
import { TravelPreferences } from './travel-preferences.model';

// Vehículo del conductor (GET /api/vehicles). La capacidad son las plazas
// para pasajeros, sin contar al conductor; el modelo («Seat Ibiza») es null
// en los registrados antes de pedirlo
export interface Vehicle {
  id: string;
  plate: string;
  // País de la matrícula (ISO 3166-1: ES, PT, FR…)
  plateCountry: string;
  brand: string | null;
  model: string | null;
  color: string | null;
  engine: VehicleEngine | null;
  capacity: number;
  status: 'available' | 'on_trip' | 'inactive';
  // Su declaración (seguro e ITV) al día: solo con él se publican viajes
  isDeclared: boolean;
}

export interface RegisterVehicleRequest {
  plate: string;
  plateCountry: string;
  capacity: number;
  brand: string;
  model: string;
  color: string;
  engine: VehicleEngine;
  // La versión de la declaración del vehículo (seguro e ITV) que acepta
  declarationVersion: string;
}

export type VehicleEngine = 'electric' | 'hybrid' | 'other';

// PATCH /api/vehicles/{id}: marca, modelo y matrícula no se cambian
export type UpdateVehicleRequest = Partial<
  Pick<RegisterVehicleRequest, 'capacity' | 'color' | 'engine'>
>;

// Si puede publicar: declaración responsable aceptada y algún vehículo
export interface DriverStatus {
  hasLicenseDeclared: boolean;
  activeVehicles: number;
  isReady: boolean;
}

export interface PublishingStatus {
  lateCancellations: number;
  publishingSuspendedUntil: string | null;
}

// Cómo recoge el conductor: en el camino (apartándose hasta maxDetourM) o en
// sus paradas (solo hacia el campus)
export type PickupMode = 'on_route' | 'stops';

// Una parada del viaje (recogida en puntos), con la hora a la que pasa
export interface TripStop {
  id: string;
  position: number;
  name: string;
  location: GeoPoint;
  // ISO 8601: cuenta el tiempo de las paradas anteriores en las que sube alguien
  estimatedAt: string;
}

export interface PublishTripRequest {
  vehicleId: string;
  origin: GeoPoint;
  destination: GeoPoint;
  // ISO 8601 (UTC). Una de las dos: hacia el campus, la llegada (el backend
  // calcula la salida con la ruta y el margen para recoger, que también
  // calcula él); desde él, la salida
  departureAt?: string;
  arrivalAt?: string;
  offeredSeats: number;
  pickupMode: PickupMode;
  // En el camino: metros que se aparta (150, 300 o 500)
  maxDetourM?: number;
  // En paradas: de 1 a 5, en cualquier orden (el backend las ordena)
  stops?: { name: string; location: GeoPoint }[];
  // Ida y vuelta: la vuelta (desde el campus), a su hora y con sus plazas
  returnTrip?: { departureAt: string; offeredSeats: number };
  // Los otros días en que se publica igual («AAAA-MM-DD»; viajes recurrentes)
  repeatDates?: string[];
  // Aceptar solas las solicitudes que caben (la vuelta lleva lo mismo)
  autoAccept?: boolean;
  // Cómo se muestran después (Mis viajes, avisos): la dirección elegida y el
  // parking del campus
  originName: string;
  destinationName: string;
  // La población de la dirección elegida: lo que ve quien no tiene plaza en
  // vez de la calle. El parking del campus no la lleva (se enseña tal cual)
  originLocality?: string;
  destinationLocality?: string;
}

// Viaje publicado (lo que la pantalla necesita del recurso de la API)
export interface PublishedTrip {
  id: string;
  departureAt: string;
  offeredSeats: number;
  maxDetourMin: number;
  pickupMode: PickupMode;
  maxDetourM: number | null;
  // Si acepta solas las solicitudes que caben
  autoAccept?: boolean;
  // En orden por la ruta; vacío si recoge en el camino
  stops: TripStop[];
  // Solo al publicar: la vuelta publicada a la vez, o null
  returnTrip?: { id: string; href: string } | null;
  // Solo al publicar: los otros días publicados a la vez (vacío si ninguno)
  repeatedTrips?: {
    date: string;
    trip: { id: string; href: string };
    returnTrip: { id: string; href: string } | null;
  }[];
}

// expired: llegó el corte (10 min antes de la salida) sin pasajeros
export type TripStatus =
  'published' | 'confirmed' | 'in_progress' | 'finished' | 'cancelled' | 'expired';

// Un viaje del conductor (GET /api/users/me/trips). Los nombres del origen y
// el destino son null en los publicados antes de guardarlos
export interface DriverTrip extends PublishedTrip {
  // El vehículo con el que se publicó (su declaración se confirma al iniciar)
  vehicleId: string;
  // «VJ-0042»: para citarlo (soporte, incidencias, panel)
  code: string;
  origin: GeoPoint;
  destination: GeoPoint;
  availableSeats: number;
  status: TripStatus;
  originName: string | null;
  destinationName: string | null;
  // Cómo terminó: el conductor, los pasajeros o el sistema (cierre
  // automático 1 h después de la llegada estimada); null si no ha terminado
  finishedBy?: 'driver' | 'passengers' | 'system' | null;
  // Cuándo terminó (ISO); null si no ha terminado
  finishedAt?: string | null;
}

// Un viaje visto por cualquiera (GET /api/trips/{id}): con quien conduce
export interface Trip extends DriverTrip {
  driver: {
    id: string;
    name: string;
    avatarKey: string | null;
    preferences: TravelPreferences;
    tripCount: number;
    rating: number | null;
  };
  origin: GeoPoint;
  destination: GeoPoint;
  originName: string | null;
  destinationName: string | null;
  vehicle: Pick<Vehicle, 'brand' | 'model' | 'color'> | null;
  // Origen y destino redondeados a unos 500 m: quien no tiene plaza no ve
  // la casa del conductor (los parkings del campus van siempre exactos)
  isLocationApproximate: boolean;
}
