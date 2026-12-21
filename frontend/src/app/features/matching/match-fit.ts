import { TripResult } from '../../core/models/trip-result.model';
import { TripSearch } from '../../core/models/trip-search.model';
import { lazyLabels } from '../../core/i18n/lazy-labels';

// Cómo encaja un viaje con la búsqueda, para el color de su fila en los
// resultados (siempre con texto: el color solo no basta). outside: fuera del
// rango buscado (cuando no hay ninguno dentro, Buscar enseña los del día)
export type MatchFit = 'good' | 'fair' | 'tight' | 'outside';

export const MATCH_FIT_LABELS: Readonly<Record<MatchFit, string>> = lazyLabels({
  good: 'screens.matchFit.good',
  fair: 'screens.matchFit.fair',
  tight: 'screens.matchFit.tight',
  outside: 'screens.matchFit.outside',
});

// Hasta 5 minutos de desvío se nota poco; desde 10, bastante
const SMALL_DETOUR_MIN = 5;
const LARGE_DETOUR_MIN = 10;

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

// Bien: cerca de la hora pedida (un tercio del margen) y con poco desvío;
// justo: cerca del límite del margen o con mucho desvío; si no, medio. La
// hora que se compara es la de llegada al ir al campus y la de salida al volver;
// en la búsqueda que sale de una plaza (reubicación o retraso), la de salida:
// su hora es la salida del viaje que deja (como compara la API). Un viaje
// fuera del rango no encaja: se dice así, sin el rojo de «justo»
export function getMatchFit(
  trip: Pick<
    TripResult,
    'arrivalTime' | 'departureTime' | 'pickupDetourMinutes' | 'minutesOutsideRange'
  >,
  search: Pick<TripSearch, 'direction' | 'time' | 'margin' | 'range' | 'relocationRequestId'>,
): MatchFit {
  if (trip.minutesOutsideRange !== undefined && trip.minutesOutsideRange !== 0) {
    return 'outside';
  }
  const comparesArrival = search.direction === 'to-campus' && !search.relocationRequestId;
  const tripTime = comparesArrival ? trip.arrivalTime : trip.departureTime;
  const offset = Math.abs(toMinutes(tripTime) - toMinutes(search.time));
  // Con rango, se mide desde la hora que manda hasta el otro lado
  const width = search.range ?? search.margin;
  const share = width > 0 ? offset / width : 0;
  const detour = trip.pickupDetourMinutes;
  if (share > 2 / 3 || detour > LARGE_DETOUR_MIN) {
    return 'tight';
  }
  return share <= 1 / 3 && detour <= SMALL_DETOUR_MIN ? 'good' : 'fair';
}
