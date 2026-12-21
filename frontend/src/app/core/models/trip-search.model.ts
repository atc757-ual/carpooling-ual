// Búsqueda de viajes del pasajero (formulario de Inicio y pantalla Buscar)

// Ir al campus o volver de él: al ir, la hora es de llegada al campus; al
// volver, de salida del campus
export type TripDirection = 'to-campus' | 'from-campus';

// El lugar de fuera del campus: una dirección elegida de las sugerencias, con
// su punto [longitud, latitud]
export interface SearchPlace {
  id: string;
  name: string;
  locality: string;
  coordinates: [number, number];
}

// El parking del campus (destino al ir, origen al volver). Con su nombre, para
// mostrarlo sin volver a pedir los parkings
export interface SearchParking {
  id: string;
  name: string;
}

export interface TripSearch {
  // Origen al ir, destino al volver
  place: SearchPlace;
  parking: SearchParking;
  direction: TripDirection;
  // AAAA-MM-DD
  date: string;
  // HH:MM, de llegada o de salida según el sentido
  time: string;
  // Minutos de margen sobre la hora (±). Solo si no hay range (búsquedas
  // guardadas antes del rango y las que salen de una plaza)
  margin: number;
  // El rango de horas, en minutos: al ir, de time menos range a time (la
  // llegada más tarde); al volver, de time (la salida más temprana) a time
  // más range
  range?: number;
  seats: number;
  // Si viene de «Buscar otro viaje» tras la cancelación del conductor: la
  // solicitud cancelada. Los resultados salen de sus opciones, con el viaje
  // que encaja al 100 % destacado arriba
  relocationRequestId?: string;
  // Si busca sin soltar la plaza de un viaje con retraso: esa plaza, que
  // conserva hasta que le acepten la nueva
  replacesRequestId?: string;
}
