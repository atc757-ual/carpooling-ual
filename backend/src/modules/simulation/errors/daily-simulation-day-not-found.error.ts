import { BusinessError } from '../../../shared/errors/business-error';

// No hay ningún día simulado con esa fecha. La capa API lo traduce a un 404
// (DAILY_SIMULATION_DAY_NOT_FOUND)
export class DailySimulationDayNotFoundError extends BusinessError {
  constructor(readonly date: string) {
    super(
      'DAILY_SIMULATION_DAY_NOT_FOUND',
      'not_found',
      'There is no simulated day on ' + date,
    );
  }
}
