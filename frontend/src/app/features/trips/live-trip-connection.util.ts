import { linkedSignal, Resource, Signal } from '@angular/core';
import { ApiError } from '../../core/models/api-error.model';

// «En curso» se refresca cada pocos segundos. Si una de esas cargas falla
// (sin conexión, el servidor caído), Angular borra el dato y la pantalla
// entera decía «No encontramos este viaje», que es falso. Con esto se guarda
// el último dato bueno mientras dura el error; al cambiar de viaje (se está
// cargando otro, sin error) se olvida
export function lastGoodValue<T>(source: Resource<T | undefined>): Signal<T | null> {
  return linkedSignal<T | null, T | null>({
    source: () => (source.hasValue() ? (source.value() ?? null) : null),
    computation: (value, previous) => value ?? (source.error() ? (previous?.value ?? null) : null),
  });
}

// El viaje (o la plaza) ya no existe o no es tuyo: entonces sí, «No
// encontramos este viaje». Con cualquier otro error, es la conexión
export function isGone(error: unknown): boolean {
  if (error === undefined || error === null) {
    return false;
  }
  const { status } = ApiError.fromHttpError(error);
  return status === 404 || status === 403;
}
