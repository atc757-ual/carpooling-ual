import { BusinessError } from '../../../shared/errors/business-error';

// Pide más plazas de las que permite el ajuste del panel («Plazas máximas por
// solicitud»; 1: solo la suya)
export class SeatsAboveLimitError extends BusinessError {
  constructor(seats: number, maxSeats: number) {
    super(
      'SEATS_ABOVE_LIMIT',
      'invalid',
      `A request can ask for at most ${maxSeats} seat(s), not ${seats}`,
    );
  }
}
