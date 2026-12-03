import { SeatRequest } from '../../../../core/models/seat-request.model';
import { closedRequestKey, hasRidden } from './closed-request';

function request(status: SeatRequest['status'], rejectionReason?: string): SeatRequest {
  return { status, rejectionReason } as SeatRequest;
}

describe('closed request', () => {
  it('gives why the seat was closed', () => {
    const key = (value: SeatRequest): string | null =>
      closedRequestKey(value)?.split('.').pop() ?? null;

    expect(key(request('rejected', 'trip_full'))).toBe('viajeCompletoTodasSus');
    expect(key(request('rejected'))).toBe('conductorAceptoEstaSolicitud');
    expect(key(request('expired'))).toBe('estaSolicitudCaducoAntes');
    expect(key(request('cancelled', 'no_show'))).toBe('canceloPorqueTePresentaste');
    expect(key(request('cancelled', 'driver_delayed'))).toBe('dejasteConductorTarde');
    expect(key(request('cancelled'))).toBe('yaCancelasteEstaSolicitud');
  });

  it('gives nothing while the seat stands', () => {
    expect(closedRequestKey(request('pending'))).toBeNull();
    expect(closedRequestKey(request('accepted'))).toBeNull();
    expect(closedRequestKey(request('completed'))).toBeNull();
  });

  it('has ridden only with the seat done, or accepted in a finished trip', () => {
    expect(hasRidden(request('completed'), 'in_progress')).toBe(true);
    expect(hasRidden(request('accepted'), 'finished')).toBe(true);
    expect(hasRidden(request('accepted'), 'in_progress')).toBe(false);
    expect(hasRidden(request('cancelled', 'driver_delayed'), 'finished')).toBe(false);
  });
});
