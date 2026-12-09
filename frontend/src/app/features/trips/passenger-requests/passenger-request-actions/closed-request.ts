import { checkmarkCircleOutline, informationCircleOutline } from 'ionicons/icons';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { isRelocatable } from '../relocation-card/relocation-card';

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

// Si el pasajero aún puede cancelar: la solicitud pendiente de un viaje
// abierto, o la plaza aceptada de un viaje que no ha empezado
export function canCancelRequest(request: SeatRequest, trip: Trip): boolean {
  if (request.status === 'pending') {
    return trip.status === 'published' || trip.status === 'confirmed';
  }
  return (
    request.status === 'accepted' &&
    trip.status !== 'in_progress' &&
    trip.status !== 'finished' &&
    trip.status !== 'cancelled'
  );
}

// Por qué ya no hay nada que hacer con la plaza (la clave del texto), o null
// si aún se puede cancelar, el viaje está en curso o lo explica otra tarjeta
export function closedReasonKey(request: SeatRequest, trip: Trip, now: number): string | null {
  const isInProgress = request.status === 'accepted' && trip.status === 'in_progress';
  if (canCancelRequest(request, trip) || isInProgress) {
    return null;
  }
  if (trip.status === 'cancelled') {
    return `${KEYS}.conductorCanceloEsteViaje`;
  }
  // Con la tarjeta de reubicación a la vista, ella lo explica
  if (isRelocatable(request, now)) {
    return null;
  }
  // Primero lo que pasó con su plaza: un viaje que terminó sin él (p. ej.
  // lo dejó porque el conductor llegaba tarde) no es «Este viaje ya terminó»
  const finishedKey = trip.status === 'finished' ? `${KEYS}.esteViajeYaTermino` : null;
  return closedRequestKey(request) ?? finishedKey;
}

// El icono del aviso: hecho (si viajó), o cualquier otro motivo de cierre
export function closedReasonIcon(request: SeatRequest, tripStatus: string): string {
  return hasRidden(request, tripStatus) ? checkmarkCircleOutline : informationCircleOutline;
}
