import { BusinessError } from '../../../shared/errors/business-error';

// El viaje se cruza en el tiempo con otro en el que el conductor tiene plaza
// aceptada como pasajero. La capa API lo traduce a un 409 (TRIP_OVERLAPS_SEAT)
export class TripOverlapsSeatError extends BusinessError {
  constructor(readonly conflictingDepartureAt: Date) {
    super(
      'TRIP_OVERLAPS_SEAT',
      'conflict',
      `The trip overlaps with a trip where you have a seat, departing at ${conflictingDepartureAt.toISOString()}`,
    );
  }
}
