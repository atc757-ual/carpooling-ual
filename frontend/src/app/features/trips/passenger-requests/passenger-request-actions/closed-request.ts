import { SeatRequest } from '../../../../core/models/seat-request.model';

const KEYS = 'screens.passengerRequestActions';

// Por qué se cerró la plaza (la clave del texto), o null si sigue en pie
// (pendiente, aceptada o realizada): rechazada, caducada, cancelada por él,
// por no presentarse o porque la dejó al llegar tarde el conductor
export function closedRequestKey(request: SeatRequest): string | null {
  switch (request.status) {
    case 'rejected':
      return request.rejectionReason === 'trip_full'
        ? `${KEYS}.viajeCompletoTodasSus`
        : `${KEYS}.conductorAceptoEstaSolicitud`;
    case 'expired':
      return `${KEYS}.estaSolicitudCaducoAntes`;
    case 'cancelled':
      return cancelledKey(request.rejectionReason);
    default:
      return null;
  }
}

function cancelledKey(reason: string | null | undefined): string {
  if (reason === 'no_show') {
    return `${KEYS}.canceloPorqueTePresentaste`;
  }
  if (reason === 'driver_delayed') {
    return `${KEYS}.dejasteConductorTarde`;
  }
  return `${KEYS}.yaCancelasteEstaSolicitud`;
}

// Si llegó a viajar: la plaza realizada, o aceptada en un viaje ya terminado
export function hasRidden(request: SeatRequest, tripStatus: string): boolean {
  return (
    request.status === 'completed' || (request.status === 'accepted' && tripStatus === 'finished')
  );
}
