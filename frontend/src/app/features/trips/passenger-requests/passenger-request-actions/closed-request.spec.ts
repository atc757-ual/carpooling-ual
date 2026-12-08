import { checkmarkCircleOutline, informationCircleOutline } from 'ionicons/icons';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import {
  canCancelRequest,
  closedReasonIcon,
  closedReasonKey,
  closedRequestKey,
  hasRidden,
} from './closed-request';

function request(status: SeatRequest['status'], rejectionReason?: string): SeatRequest {
  return { status, rejectionReason } as SeatRequest;
}

function trip(status: Trip['status']): Trip {
  return { status } as Trip;
}

const NOW = Date.parse('2099-01-15T08:00:00.000Z');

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

  it('lets the passenger cancel a pending request or a seat before the trip starts', () => {
    expect(canCancelRequest(request('pending'), trip('published'))).toBe(true);
    expect(canCancelRequest(request('pending'), trip('confirmed'))).toBe(true);
    expect(canCancelRequest(request('pending'), trip('in_progress'))).toBe(false);
    expect(canCancelRequest(request('accepted'), trip('confirmed'))).toBe(true);
    expect(canCancelRequest(request('accepted'), trip('in_progress'))).toBe(false);
    expect(canCancelRequest(request('accepted'), trip('finished'))).toBe(false);
    expect(canCancelRequest(request('accepted'), trip('cancelled'))).toBe(false);
    expect(canCancelRequest(request('completed'), trip('finished'))).toBe(false);
  });

  describe('closedReasonKey', () => {
    const key = (value: SeatRequest, status: Trip['status']): string | null =>
      closedReasonKey(value, trip(status), NOW)?.split('.').pop() ?? null;

    it('gives nothing while the seat can be cancelled or the trip is on', () => {
      expect(key(request('pending'), 'published')).toBeNull();
      expect(key(request('accepted'), 'confirmed')).toBeNull();
      expect(key(request('accepted'), 'in_progress')).toBeNull();
    });

    it('says the driver cancelled the trip before anything else', () => {
      expect(key(request('accepted'), 'cancelled')).toBe('conductorCanceloEsteViaje');
      expect(key(request('cancelled'), 'cancelled')).toBe('conductorCanceloEsteViaje');
    });

    it('leaves it to the relocation card while it is on screen', () => {
      const left = {
        ...request('cancelled', 'driver_delayed'),
        cancelledAt: new Date(NOW - 60_000).toISOString(),
      };

      expect(closedReasonKey(left, trip('finished'), NOW)).toBeNull();
    });

    it('says what happened to the seat before that the trip finished', () => {
      expect(key(request('cancelled', 'no_show'), 'finished')).toBe('canceloPorqueTePresentaste');
      expect(key(request('completed'), 'finished')).toBe('esteViajeYaTermino');
      expect(key(request('accepted'), 'finished')).toBe('esteViajeYaTermino');
      expect(key(request('completed'), 'in_progress')).toBeNull();
    });
  });

  it('marks the notice as done only if the passenger rode', () => {
    expect(closedReasonIcon(request('completed'), 'finished')).toBe(checkmarkCircleOutline);
    expect(closedReasonIcon(request('cancelled'), 'finished')).toBe(informationCircleOutline);
  });
});
