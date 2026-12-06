import { BusinessError } from '../../../shared/errors/business-error';

// Soltar la plaza por retraso solo vale si el gemelo avisó del retraso
export class DriverNotDelayedError extends BusinessError {
  constructor(readonly requestId: string) {
    super(
      'DRIVER_NOT_DELAYED',
      'conflict',
      `No delay of the driver has been detected for seat request ${requestId}`,
    );
  }
}
