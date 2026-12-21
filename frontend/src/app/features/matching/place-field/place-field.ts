import { translate, TranslocoPipe } from '@jsverse/transloco';
import {
  Component,
  ElementRef,
  computed,
  DestroyRef,
  forwardRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, NgControl } from '@angular/forms';
import { IonIcon, IonInput, ModalController } from '@ionic/angular';
import { presentOverParent } from '../../../shared/utils/modal-stack.util';
import { closeCircleOutline, locateOutline, mapOutline } from 'ionicons/icons';
import { EMPTY, fromEvent, map, Subject } from 'rxjs';
import { Place, PlaceSuggestion } from '../../../core/models/place.model';
import { SearchPlace } from '../../../core/models/trip-search.model';
import { rethrowUnlessApiError } from '../../../core/models/api-error.model';
import { LocationError, LocationService } from '../../../core/services/location/location.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { LocationModal, LocationModalResult } from '../location-modal/location-modal';
import { Combobox, ComboboxState } from '../../../shared/components/ui/combobox/combobox';
import { PlaceSearchModal } from '../place-search-modal/place-search-modal';
import {
  hasPortalNumber,
  LOCATION_MESSAGES,
  MIN_LETTERS,
  streamSuggestions,
} from './place-suggestions.util';

const UNAVAILABLE_KEY = 'screens.placeField.unavailable';
// Escritorio: el campo con su lista debajo; por debajo, la búsqueda a
// pantalla completa (el punto de corte md de theme/_breakpoints.scss)
const DESKTOP_QUERY = '(min-width: 768px)';
// Donde empieza el pin de «Elegir en el mapa» sin dirección: el centro de
// Almería
const ALMERIA_CENTER: [number, number] = [-2.4637, 36.8381];

// Una dirección de la API como lugar elegido (también al añadir una parada en
// el mapa)
export function toSearchPlace(place: Place): SearchPlace {
  return {
    id: place.id,
    name: place.name,
    locality: place.locality,
    coordinates: place.location.coordinates,
  };
}

// Campo de dirección (origen al ir, destino al volver) para formularios
// reactivos: mientras se escribe sugiere direcciones de la provincia
// (CartoCiudad, con su atribución) y su valor es la dirección ELEGIDA, con su
// punto, o null mientras no se elige una. Fuera de la zona de servicio no se
// puede elegir: «Aún no llegamos a Vera…». En el origen (canLocate), además:
// «Usar mi ubicación» rellena la dirección con la del dispositivo (la primera
// vez, con una ventana que explica para qué y pide el permiso) y, con una
// dirección elegida (en los dos), «Ajustar en el mapa» (LocationModal)
// Lo que hay en el desplegable de escritorio: una sugerencia, o una de las
// opciones de la ventana de búsqueda del móvil
type PlaceOption =
  { kind: 'suggestion'; suggestion: PlaceSuggestion } | { kind: 'locate' | 'map' | 'clear' };

@Component({
  selector: 'app-place-field',
  imports: [IonIcon, IonInput, Combobox, TranslocoPipe],
  templateUrl: './place-field.html',
  styleUrl: './place-field.scss',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PlaceField), multi: true },
  ],
})
export class PlaceField implements ControlValueAccessor {
  private readonly places = inject(PlacesService);
  private readonly location = inject(LocationService);
  private readonly modalController = inject(ModalController);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // «Origen» o «Destino» (nombre del campo para los lectores de pantalla)
  readonly label = input.required<string>();
  readonly placeholder = input.required<string>();
  readonly icon = input.required<string>();
  // Con «Usar mi ubicación»: solo en el origen (al volver del campus, la
  // ubicación del momento no es el destino)
  readonly canLocate = input(false);
  // En rojo, con «Elige una dirección de la lista.» (lo decide el formulario)
  readonly showError = input(false);

  readonly text = signal('');
  readonly suggestions = signal<readonly PlaceSuggestion[]>([]);
  readonly selected = signal<SearchPlace | null>(null);
  // En escritorio, el desplegable bajo el campo tiene lo mismo que la ventana
  // de búsqueda del móvil: sin escribir (o con la dirección ya elegida), las
  // opciones; al escribir, las sugerencias y, al final, el mapa
  readonly isFocused = signal(false);
  // La calle elegida sin número: mientras se escribe en ella, se pide el número
  private readonly streetWithoutNumber = signal<string | null>(null);
  readonly isAskingNumber = computed(() => {
    const street = this.streetWithoutNumber();
    const text = this.text();
    return (
      street !== null &&
      text.startsWith(street) &&
      !hasPortalNumber(text) &&
      !this.isShowingOptions()
    );
  });
  // Una calle sin número: vale, pero se pide añadirlo o ajustarlo en el mapa
  // (no se obliga: hay quien prefiere no darlo y sitios sin número)
  readonly isMissingNumber = computed(() => {
    const selected = this.selected();
    return selected !== null && !hasPortalNumber(selected.name);
  });
  readonly isSearching = signal(false);
  private lastQuery = '';
  // La dirección válida de antes de empezar a cambiarla
  private previous: SearchPlace | null = null;
  readonly isShowingOptions = computed(() => {
    const text = this.text();
    return text.trim().length === 0 || text === this.selected()?.name;
  });
  readonly options = computed<readonly PlaceOption[]>(() => {
    if (!this.isFocused() || this.isMobile()) {
      return [];
    }
    if (!this.isShowingOptions()) {
      return [
        ...this.suggestions().map((suggestion) => ({ kind: 'suggestion' as const, suggestion })),
        { kind: 'map' },
      ];
    }
    return [
      ...(this.canLocate() ? [{ kind: 'locate' as const }] : []),
      { kind: 'map' },
      ...(this.selected() ? [{ kind: 'clear' as const }] : []),
    ];
  });
  // Buscado y sin nada: lo dice, con el mapa debajo
  readonly hasNoResults = computed(
    () =>
      !this.isShowingOptions() &&
      !this.isSearching() &&
      !this.message() &&
      this.text().trim().length >= MIN_LETTERS &&
      this.suggestions().length === 0,
  );
  // Para el campo (appCombobox): elegir con el teclado. Las sugerencias salen
  // con la primera resaltada; las opciones no (Tab no debe usar la ubicación)
  readonly combobox = new ComboboxState(
    () => this.options().length,
    (index) => void this.handleOption(this.options()[index]),
    () => !this.isShowingOptions() && this.suggestions().length > 0,
  );
  // Bajo el campo: lo que se está haciendo («Buscando tu ubicación…»)…
  readonly status = signal<string | null>(null);
  // …o un aviso: sin cobertura, sin permiso o el servicio caído
  readonly message = signal<string | null>(null);
  // Recién elegida: solo para el lector, que si no se queda en «Comprobando la
  // dirección…» sin saber si ha valido (el valor del campo no lo vuelve a leer)
  readonly isJustChosen = signal(false);
  readonly isDisabled = signal(false);
  private readonly desktopQuery = globalThis.matchMedia?.(DESKTOP_QUERY);
  readonly isMobile = toSignal(
    this.desktopQuery
      ? fromEvent<MediaQueryListEvent>(this.desktopQuery, 'change').pipe(
          map(({ matches }) => !matches),
        )
      : EMPTY,
    { initialValue: this.desktopQuery ? !this.desktopQuery.matches : false },
  );
  // En rojo solo si no hay ya un aviso (p. ej. el de cobertura: uno basta), ni
  // se está buscando algo (al pulsar la mira, el campo pierde el foco y se
  // marcaría en rojo un instante antes de rellenarse). Tampoco mientras se
  // está en el campo (las sugerencias solo se ven con el foco): se puede
  // borrar y escribir sin que salga el error, que se ve al salir. Lo escrito
  // a medias se queda, en rojo, para corregirlo sin volver a empezar
  readonly hasError = computed(
    () => this.showError() && !this.isFocused() && !this.message() && !this.status(),
  );

  protected readonly locateIcon = locateOutline;
  protected readonly mapIcon = mapOutline;
  protected readonly clearIcon = closeCircleOutline;

  private readonly queries = new Subject<string>();
  private onChange: (value: SearchPlace | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private readonly injector = inject(Injector);

  constructor() {
    streamSuggestions(this.queries, this.places, () => this.warn(translate(UNAVAILABLE_KEY)))
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((suggestions) => {
        this.suggestions.set(suggestions);
        this.isSearching.set(false);
        // Con las sugerencias, la primera resaltada (como al escribir). Solo
        // escribiendo: al elegir, la lista vacía no debe abrir las opciones
        if (suggestions.length > 0 && !this.isShowingOptions()) {
          this.combobox.reset();
        }
      });
  }

  writeValue(place: SearchPlace | null): void {
    this.selected.set(place);
    this.isJustChosen.set(false);
    this.text.set(place?.name ?? '');
    this.message.set(null);
    this.suggestions.set([]);
  }

  registerOnChange(onChange: (value: SearchPlace | null) => void): void {
    this.onChange = onChange;
  }

  registerOnTouched(onTouched: () => void): void {
    this.onTouched = onTouched;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }

  // Al escribir, la dirección elegida deja de valer hasta elegir otra
  handleInput(text: string): void {
    this.text.set(text);
    this.message.set(null);
    this.isJustChosen.set(false);
    if (this.selected()) {
      // La que había, para volver a ella si se sale sin elegir otra
      this.previous = this.selected();
      this.selected.set(null);
      this.onChange(null);
    }
    if (text === '') {
      // Borrarla entera es quitarla: al salir no vuelve
      this.previous = null;
      this.markAsUntouched();
    }
    const query = text.trim();
    if (query !== this.lastQuery) {
      this.lastQuery = query;
      this.isSearching.set(query.length >= MIN_LETTERS);
    }
    this.queries.next(text);
  }

  // Quitar la dirección (o borrarla entera) no es un error: el campo vuelve a
  // estar como al empezar. Al seguir sin ella, el formulario lo marca igual
  private markAsUntouched(): void {
    this.injector.get(NgControl, null, { self: true })?.control?.markAsUntouched();
  }

  // El aviso (sin permiso, fuera de la zona, el servicio caído): en el móvil,
  // bajo el campo; en escritorio, arriba del desplegable (bajo el campo, solo
  // para el lector de pantalla)
  private warn(text: string): void {
    this.message.set(text);
  }

  // Lo elegido en el desplegable de escritorio. Al elegir, se cierra; con un
  // aviso (p. ej. sin permiso de ubicación), se queda abierto para leerlo
  async handleOption(option: PlaceOption | undefined): Promise<void> {
    switch (option?.kind) {
      case 'suggestion':
        // Una calle sin número no se elige: se escribe con la coma para
        // seguir con el número, y arriba se pide
        if (!hasPortalNumber(option.suggestion.name)) {
          this.askForNumber(option.suggestion.name);
          break;
        }
        this.combobox.dismiss();
        await this.handleSelect(option.suggestion);
        break;
      case 'locate':
        await this.handleUseLocation();
        if (!this.message()) {
          this.combobox.dismiss();
        }
        break;
      case 'map': {
        this.combobox.dismiss();
        const selected = this.selected()?.coordinates;
        await this.pickOnMap(selected ?? ALMERIA_CENTER, selected === undefined);
        // Al cerrarse el mapa, Ionic devuelve el foco al campo: sin abrir la
        // lista otra vez, que ya se ha elegido
        this.combobox.dismiss();
        break;
      }
      case 'clear':
        this.handleInput('');
        break;
    }
  }

  // «Calle Profesor Mulian, »: el foco sigue en el campo para escribir el
  // número; las sugerencias que salgan ya lo llevan
  private askForNumber(street: string): void {
    this.streetWithoutNumber.set(street);
    this.handleInput(`${street}, `);
    this.combobox.reset();
  }

  // Lo que distingue cada opción en la lista (track)
  protected optionKey(option: PlaceOption): string {
    return option.kind === 'suggestion' ? option.suggestion.id : option.kind;
  }

  // Al salir sin elegir: si lo escrito es una sugerencia con número, esa; si
  // se estaba cambiando una dirección, vuelve la que había. Si no, lo escrito
  // se borra, sin marcar el error. Al enviar, el formulario marca todos y
  // «Elige una dirección de la lista» sale si sigue vacío
  handleBlur(): void {
    if (!this.selected() && this.text().trim() !== '') {
      const typed = normalize(this.text());
      const match = this.suggestions().find(
        ({ name }) => hasPortalNumber(name) && normalize(name) === typed,
      );
      if (match) {
        void this.handleSelect(match);
        return;
      }
      const previous = this.previous;
      if (previous) {
        this.restore(previous);
        return;
      }
      // Sin una dirección válida, lo escrito no vale: se borra, sin error
      this.handleInput('');
    }
  }

  private restore(place: SearchPlace): void {
    this.previous = null;
    this.text.set(place.name);
    this.selected.set(place);
    this.suggestions.set([]);
    this.queries.next('');
    this.onChange(place);
  }

  // La dirección con su punto: dentro de la zona, es el valor del campo; fuera,
  // el aviso de cobertura
  async handleSelect(suggestion: PlaceSuggestion): Promise<void> {
    this.suggestions.set([]);
    this.queries.next('');
    this.text.set(suggestion.name);
    await this.resolve(translate('screens.placeField.comprobandoDireccion'), async () =>
      this.applyPlace(await this.places.getPlace(suggestion.id)),
    );
  }

  // «Usar mi ubicación»: con el permiso ya dado, la busca y rellena el campo
  // sin más; si no, primero la ventana que explica para qué y lo pide
  async handleUseLocation(): Promise<void> {
    this.message.set(null);
    this.status.set(translate('screens.placeField.buscandoUbicacion'));
    let point: [number, number] | null;
    if ((await this.location.checkPermission()) === 'granted') {
      point = await this.resolve(translate('screens.placeField.buscandoUbicacion'), () =>
        this.location.getCurrentPoint(),
      );
    } else {
      this.status.set(null);
      const { data, role } = await this.openLocationModal({});
      point = role === 'located' && Array.isArray(data) ? data : null;
    }
    if (point) {
      await this.fillFromPoint(point);
    }
  }

  // En el móvil, tocar el campo abre la búsqueda a pantalla completa
  // (PlaceSearchModal); lo que se elige allí se resuelve aquí, como en el
  // escritorio
  async handleOpenSearch(): Promise<void> {
    if (!this.isMobile() || this.isDisabled()) {
      return;
    }
    // Hoja al 75 %, que se puede subir a pantalla completa si con el teclado
    // la lista queda apretada. Se cierra arrastrándola
    const modal = await this.modalController.create({
      component: PlaceSearchModal,
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
      handle: true,
      componentProps: {
        title: this.label(),
        placeholder: this.placeholder(),
        canLocate: this.canLocate(),
        initialText: this.text(),
      },
    });
    await presentOverParent(modal, this.host.nativeElement);
    const { data, role } = await modal.onDidDismiss<PlaceSuggestion | Place | null>();
    if (role !== 'clear') {
      this.onTouched();
    }
    if (role === 'suggestion' && data) {
      await this.handleSelect(data as PlaceSuggestion);
    } else if (role === 'place' && data) {
      // La ubicación del momento, ya confirmada en la ventana
      this.message.set(null);
      this.applyPlace(data as Place);
    } else if (role === 'clear') {
      this.handleInput('');
    } else if (role === 'locate') {
      await this.handleUseLocation();
    } else if (role === 'map') {
      // Sin dirección, desde el centro de Almería, y el mapa va a donde está
      // el usuario en cuanto se sabe (si ya dio el permiso)
      const selected = this.selected()?.coordinates;
      await this.pickOnMap(selected ?? ALMERIA_CENTER, selected === undefined);
    }
  }

  // El pin en ese punto, para moverlo; «Usar esta dirección» la aplica
  private async pickOnMap(point: [number, number], centerOnUser = false): Promise<void> {
    const { data, role } = await this.openLocationModal({ adjustPoint: point, centerOnUser });
    if (role === 'select' && data && !Array.isArray(data)) {
      this.message.set(null);
      this.applyPlace(data);
    }
  }

  // Al abrir Buscar con el permiso ya dado: la dirección de ese punto, sin
  // avisos (si cae fuera de la zona de servicio o falla, el campo se queda
  // vacío). Debajo se ve «Desde tu ubicación actual»
  async fillQuietly(point: [number, number]): Promise<void> {
    try {
      const place = await this.places.reverse(point);
      if (place.isCovered && !this.selected() && this.text() === '') {
        this.applyPlace(place);
        this.isJustChosen.set(false);
      }
    } catch (error) {
      // Sin dirección (la API no la encuentra o no responde): se escribe a mano
      rethrowUnlessApiError(error);
    }
  }

  private async fillFromPoint(point: [number, number]): Promise<void> {
    this.suggestions.set([]);
    await this.resolve(translate('screens.placeField.buscandoDireccion'), async () =>
      this.applyPlace(await this.places.reverse(point)),
    );
  }

  // Tan alta como su contenido: en el móvil, pegada abajo; en escritorio,
  // centrada (ion-modal.location-dialog, en el tema)
  private async openLocationModal(
    componentProps: Partial<Pick<LocationModal, 'adjustPoint' | 'centerOnUser'>>,
  ): Promise<{ data?: LocationModalResult; role?: string }> {
    const modal = await this.modalController.create({
      component: LocationModal,
      componentProps,
      cssClass: 'location-dialog',
    });
    await presentOverParent(modal, this.host.nativeElement);
    return modal.onDidDismiss<LocationModalResult>();
  }

  // Hace algo con su texto de estado debajo; si falla, el aviso que toque
  // (y null)
  private async resolve<T>(status: string, action: () => Promise<T>): Promise<T | null> {
    this.status.set(status);
    try {
      return await action();
    } catch (error) {
      this.warn(
        error instanceof LocationError
          ? LOCATION_MESSAGES[error.reason]
          : translate(UNAVAILABLE_KEY),
      );
      return null;
    } finally {
      this.status.set(null);
      // Como al salir del campo: si no se pudo (sin permiso, sin señal) y
      // sigue vacío, no es un error suyo; ya lo dice el aviso
      if (this.text() !== '') {
        this.onTouched();
      }
    }
  }

  // Cada dirección resuelta sustituye a la anterior: si vale, quita el aviso
  // que hubiera; si no, el aviso y ninguna dirección. En el móvil se escribe en
  // la hoja (PlaceSearchModal), así que handleInput no los había limpiado
  private applyPlace(place: Place): void {
    this.previous = null;
    this.text.set(place.name);
    if (place.isCovered) {
      this.message.set(null);
      this.selected.set(toSearchPlace(place));
      this.isJustChosen.set(true);
      this.onChange(this.selected());
    } else {
      if (this.selected()) {
        this.selected.set(null);
        this.onChange(null);
      }
      this.warn(
        translate('screens.placeField.aunLlegamosEsperamosTener', {
          municipality: place.municipality,
        }),
      );
    }
  }
}

// Para comparar lo escrito con una sugerencia: sin mayúsculas, tildes,
// puntuación (la coma antes del número) ni espacios de más
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
