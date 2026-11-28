// GET /api/requests/{id}/driver-delay: si el pasajero puede dejar el viaje
// porque el gemelo avisó de que su conductor llega tarde (aún sin subir y con
// el viaje en curso)
export interface DriverDelay {
  '@type'?: 'DriverDelay';
  canLeave: boolean;
}
