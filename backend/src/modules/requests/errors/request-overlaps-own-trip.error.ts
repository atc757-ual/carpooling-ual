import { BusinessError } from '../../../shared/errors/business-error';

// Pedir plaza en un viaje que se cruza en el tiempo con uno activo que el
// pasajero conduce. La capa API lo traduce a un 409 (REQUEST_OVERLAPS_OWN_TRIP)
export class RequestOverlapsOwnTripError extends BusinessError {
  constructor(readonly conflictingDepartureAt: Date) {
    super(
      'REQUEST_OVERLAPS_OWN_TRIP',
      'conflict',
      `The trip overlaps with a trip you drive, departing at ${conflictingDepartureAt.toISOString()}`,
    );
  }
}
