import {
  catchError,
  delay,
  distinctUntilChanged,
  map,
  Observable,
  of,
  switchMap,
  timer,
} from 'rxjs';
import { PlaceSuggestion } from '../../../core/models/place.model';
import { PlacesService } from '../../../core/services/places/places.service';
import { LocationError } from '../../../core/services/location/location.service';
import { lazyLabels } from '../../../core/i18n/lazy-labels';

// Letras a partir de las que se sugieren direcciones, y la espera tras la
// última tecla (para no pedir una búsqueda por letra)
export const MIN_LETTERS = 3;
const DEBOUNCE_MS = 300;
// Sin resultados se espera un poco más: el buscador no encuentra las palabras a
// medias («Plaza Pue») y se decía «No encontramos esa dirección» al escribir
const EMPTY_DELAY_MS = 700;

// Las sugerencias de lo que se va escribiendo: a partir de 3 letras y tras
// 300 ms sin teclear; cada letra descarta la búsqueda anterior. Si el servicio falla, ninguna y el aviso
// (onUnavailable). La usan el campo (PlaceField) y, en el móvil, la ventana
// de búsqueda (PlaceSearchModal)
export function streamSuggestions(
  queries: Observable<string>,
  places: PlacesService,
  onUnavailable: () => void,
): Observable<readonly PlaceSuggestion[]> {
  return queries.pipe(
    map((text) => text.trim()),
    distinctUntilChanged(),
    switchMap((text) =>
      text.length < MIN_LETTERS
        ? of([])
        : timer(DEBOUNCE_MS).pipe(
            switchMap(() => places.suggest(text)),
            switchMap((suggestions) =>
              suggestions.length > 0 ? of(suggestions) : of([]).pipe(delay(EMPTY_DELAY_MS)),
            ),
            catchError(() => {
              onUnavailable();
              return of([]);
            }),
          ),
    ),
  );
}

// La API escribe el número de portal al final, tras una coma («Calle Profesor
// Mulian, 20»; formatAddress en el backend). Sin él, es la calle entera y el
// punto puede quedar lejos de la puerta
export function hasPortalNumber(name: string): boolean {
  return /, \d+$/.test(name.trim());
}

// Por qué no se pudo usar la ubicación (el campo y la ventana de búsqueda)
export const LOCATION_MESSAGES: Readonly<Record<LocationError['reason'], string>> = lazyLabels({
  denied: 'screens.placeField.locationDenied',
  unavailable: 'screens.placeField.locationUnavailable',
  revoked: 'screens.placeField.locationRevoked',
});
