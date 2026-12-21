// Tiempos de las reglas de los viajes, juntos para que encajen entre sí
export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

// RF-11: un viaje confirmado se puede iniciar desde 10 minutos antes de su
// salida: lo justo para ponerse en marcha sin llegar antes de hora a recoger
// (la hora de recogida es un compromiso con el pasajero)
export const START_WINDOW_MIN = 10;

// Cancelar con la plaza aceptada a poco de la salida es tardío: el
// conductor, a menos de 20 minutos, porque deja a
// sus pasajeros sin tiempo de buscar otro viaje; el pasajero, a menos de 10,
// cuando su plaza ya no la puede pedir nadie (se cierran las solicitudes,
// REQUEST_CUTOFF_MIN)
export const DRIVER_LATE_CANCELLATION_LEAD_MIN = 20;
export const PASSENGER_LATE_CANCELLATION_LEAD_MIN = 10;

// Antelación mínima para publicar o mover la salida (la misma que respeta la
// hora que propone Publicar por defecto): 30 min, el valor base de Agatz et
// al. (2011, Transportation Research Part B 45(9)). Encaja con los demás
// tiempos: el aviso de solicitudes pendientes (30), la cancelación tardía del
// conductor (20, deja 10 min para cancelar sin penalización) y el corte (10,
// deja 20 min para pedir y aceptar plaza)
export const MIN_DEPARTURE_LEAD_MIN = 30;

// Máximo de viajes no cancelados de un conductor en un mismo día (hora de
// Madrid): ida y vuelta dos veces es el uso normal; más apunta a un abuso
export const MAX_TRIPS_PER_DAY = 4;

// Corte de las solicitudes (10 min antes de la salida): desde entonces el
// viaje no sale en la búsqueda, no admite solicitudes nuevas ni respuestas, y
// las pendientes caducan. Un solo corte, para que nadie pida una plaza que el
// conductor ya no puede aceptar
export const REQUEST_CUTOFF_MIN = 10;

// Margen tras la hora pactada para cancelar automáticamente viajes que el
// conductor no inició (10 min, como el de antes para iniciarlo). A la hora de
// salida, si aún no ha iniciado, se le recuerda
export const UNSTARTED_TRIP_CANCEL_WINDOW_MIN = 10;

// Aviso al conductor con solicitudes por responder: 30 min antes de la salida
// (le quedan 20 hasta el corte, en que caducan)
export const PENDING_REQUESTS_REMINDER_MIN = 30;

// Margen de cortesía en el punto de recogida antes de poder marcar «No se presentó» (5 min)
export const PICKUP_NO_SHOW_WAIT_MIN = 5;

// Recogidas: cada parada con alguien
// que sube suma este tiempo al viaje, y el desvío máximo (max_detour_min) es
// el presupuesto total del viaje, con los desvíos y las paradas de todos
export const STOP_TIME_MIN = 2;
// Modo en ruta: cuánto se aparta el conductor de su camino para recoger
export const ALLOWED_MAX_DETOUR_M = [150, 300, 500] as const;
export const DEFAULT_MAX_DETOUR_M = 300;

// El desvío máximo del viaje lo calcula el sistema (antes lo elegía el conductor entre 5 y 20 min, que no tenía
// sentido recogiendo a 150-500 m o en paradas). En ruta: cada plaza, su
// parada y el rodeo de ir y volver a la ruta según cuánto se aparta (a unos
// 20 km/h por ciudad); en paradas: el rodeo de la ruta por ellas y su parada
const PICKUP_DETOUR_MIN_BY_RADIUS: Readonly<Record<number, number>> = {
  150: 1,
  300: 2,
  500: 3,
};
// Las paradas no pueden alargar la ruta más que esto (STOPS_EXCEED_DETOUR):
// una parada a desmano deja de ser «en el camino»
export const MAX_STOPS_ROUTE_DETOUR_MIN = 10;

export function detourBudgetMin(trip: {
  isStops: boolean;
  offeredSeats: number;
  maxDetourM: number | null | undefined;
  // En paradas: lo que alargan la ruta y cuántas hay
  routeDetourMin: number;
  stopCount: number;
}): number {
  if (trip.isStops) {
    return Math.round(trip.routeDetourMin) + STOP_TIME_MIN * trip.stopCount;
  }
  const pickupMin =
    PICKUP_DETOUR_MIN_BY_RADIUS[trip.maxDetourM ?? DEFAULT_MAX_DETOUR_M] ??
    PICKUP_DETOUR_MIN_BY_RADIUS[DEFAULT_MAX_DETOUR_M];
  return trip.offeredSeats * (STOP_TIME_MIN + pickupMin);
}
// Modo en puntos: paradas por viaje y distancia a pie hasta una parada
export const MAX_TRIP_STOPS = 5;
export const WALK_RADIUS_M = 800;
// Sin paradas (y a la vuelta), lo lejos que puede pasar la ruta del conductor
// de la dirección del pasajero para buscarla
export const PICKUP_RADIUS_M = 800;

// Cancelaciones tardías (conductor y pasajero, la misma regla): con 3 en 30
// días, 7 días sin publicar (conductor) o sin pedir plaza (pasajero)
export const LATE_CANCELLATION_WINDOW_DAYS = 30;
export const LATE_CANCELLATIONS_TO_SUSPEND = 3;
export const PUBLISHING_SUSPENSION_DAYS = 7;

// Publicar eligiendo la llegada (hacia el campus): la salida deja tiempo para
// la ruta y para el desvío máximo, así que el conductor llega a esa hora como
// muy tarde aunque recoja a alguien (sin recoger a nadie, llega antes)
export function departureForArrival(
  arrivalAt: Date,
  durationMin: number,
  maxDetourMin: number,
): Date {
  return new Date(
    arrivalAt.getTime() - (durationMin + maxDetourMin) * MINUTE_MS,
  );
}

// La salida de un viaje que se publica: la dada o, con la llegada, la que deja
// tiempo para la ruta y el desvío máximo. PublishTripDto exige una de las dos
export function resolveDeparture(
  { departureAt, arrivalAt }: { departureAt?: Date; arrivalAt?: Date },
  durationMin: number,
  maxDetourMin: number,
): Date {
  if (arrivalAt !== undefined) {
    return departureForArrival(arrivalAt, durationMin, maxDetourMin);
  }
  if (departureAt === undefined) {
    throw new Error('A trip needs departureAt or arrivalAt');
  }
  return departureAt;
}
// Cierre automático: un viaje en curso
// que nadie termina pasa a finalizado 1 h después de su llegada estimada (la
// salida, o el inicio si fue más tarde, más la duración de la ruta)
export const AUTO_FINISH_AFTER_ARRIVAL_MIN = 60;
