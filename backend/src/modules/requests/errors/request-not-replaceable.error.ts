import { BusinessError } from '../../../shared/errors/business-error';

// Solo se pide un viaje «en sustitución» de una plaza propia aceptada, en un
// viaje en curso con aviso de retraso y sin haber subido aún, y en otro viaje
export class RequestNotReplaceableError extends BusinessError {
  constructor(readonly requestId: string) {
    super(
      'REQUEST_NOT_REPLACEABLE',
      'conflict',
      `The request ${requestId} is not an accepted seat on a delayed trip that can be replaced`,
    );
  }
}
