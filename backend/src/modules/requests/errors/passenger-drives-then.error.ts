import { BusinessError } from '../../../shared/errors/business-error';

// Aceptar una solicitud pendiente cuyo pasajero publicó después un viaje
// propio que se cruza con este (la pendiente no se lo impidió). La capa API
// lo traduce a un 409 (PASSENGER_DRIVES_THEN)
export class PassengerDrivesThenError extends BusinessError {
  constructor(readonly requestId: string) {
    super(
      'PASSENGER_DRIVES_THEN',
      'conflict',
      `The passenger of request ${requestId} drives another trip at that time`,
    );
  }
}
