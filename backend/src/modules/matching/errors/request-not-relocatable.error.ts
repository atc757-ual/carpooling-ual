import { BusinessError } from '../../../shared/errors/business-error';

// Solo se buscan otros viajes para una solicitud que se canceló porque el
// conductor canceló el suyo o llegaba tarde (no si la canceló el propio
// pasajero), en los 30 min siguientes, o para la plaza aún aceptada de un
// viaje en curso con aviso de retraso
export class RequestNotRelocatableError extends BusinessError {
  constructor(readonly requestId: string) {
    super(
      'REQUEST_NOT_RELOCATABLE',
      'conflict',
      `The request ${requestId} was not cancelled by its driver in the last 30 minutes and is not a seat on a delayed trip`,
    );
  }
}
