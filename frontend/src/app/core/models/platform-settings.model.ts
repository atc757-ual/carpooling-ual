// Los ajustes de la plataforma que necesita la app (GET /api/settings): lo
// que el administrador enciende o apaga para todos
export interface PlatformSettings {
  // Publicar el mismo viaje varios días a la vez (viajes recurrentes)
  multiDayPublishing: boolean;
  // Plazas que puede pedir un pasajero en una solicitud (1: solo la suya, y
  // Buscar no enseña el selector de plazas)
  maxSeatsPerRequest: number;
}
