import {
  Component,
  computed,
  DestroyRef,
  inject,
  Input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { translate, TranslocoPipe } from '@jsverse/transloco';
import {
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
  ModalController,
} from '@ionic/angular';
import {
  closeCircle,
  closeCircleOutline,
  locateOutline,
  locationOutline,
  mapOutline,
  navigateCircleOutline,
} from 'ionicons/icons';
import { Subject } from 'rxjs';
import { Place, PlaceSuggestion } from '../../../core/models/place.model';
import { LocationError, LocationService } from '../../../core/services/location/location.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { ModalHeader } from '../../../shared/components/modals/modal-header/modal-header';
import {
  hasPortalNumber,
  LOCATION_MESSAGES,
  MIN_LETTERS,
  streamSuggestions,
} from '../place-field/place-suggestions.util';
import { SearchbarLabels } from '../../../shared/directives/searchbar-labels.directive';

// Lo que se elige en la ventana: una sugerencia, la dirección de la ubicación
// del momento (ya confirmada), pedir el permiso de ubicación (la primera vez,
// lo explica el campo) o elegir el punto en el mapa (lo resuelve PlaceField)
export type PlaceSearchRole = 'suggestion' | 'place' | 'locate' | 'map' | 'clear';

// En el móvil, el origen o el destino se eligen en una ventana a pantalla
// completa (como en las apps de mapas): arriba se escribe, con el teclado
// abierto la lista de direcciones tiene todo el alto y, antes de escribir,
// los atajos «Usar mi ubicación» (solo en el origen) y «Elegir en el mapa».
// En escritorio, el campo sigue con su lista bajo él (23/11/2026)
// Lo que se espera, con el foco ya en el campo, para pedir el número
const ASK_NUMBER_DELAY_MS = 500;

@Component({
  selector: 'app-place-search-modal',
  imports: [
    SearchbarLabels,
    IonContent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonSearchbar,
    ModalHeader,
    TranslocoPipe,
  ],
  templateUrl: './place-search-modal.html',
  styleUrl: './place-search-modal.scss',
})
export class PlaceSearchModal implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly places = inject(PlacesService);
  private readonly location = inject(LocationService);

  // «Origen» o «Destino»: el título de la ventana
  @Input() title = '';
  @Input() placeholder = '';
  @Input() canLocate = false;
  // Lo que ya tenía el campo, para seguir desde ahí
  @Input() initialText = '';

  readonly text = signal('');
  readonly suggestions = signal<readonly PlaceSuggestion[]>([]);
  readonly message = signal<string | null>(null);
  // «Usar mi ubicación»: lo que se está haciendo y la dirección encontrada,
  // arriba de la lista para confirmarla
  readonly status = signal<string | null>(null);
  readonly located = signal<Place | null>(null);
  // Pidiendo sugerencias para lo escrito; y lo último que se pidió (si no
  // cambia, no se vuelve a pedir y no hay que esperar nada)
  readonly isSearching = signal(false);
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
  private lastQuery = '';
  // Buscado y sin nada: lo dice, con «Elegir en el mapa» debajo
  readonly hasNoResults = computed(
    () =>
      !this.isShowingOptions() &&
      !this.isSearching() &&
      !this.message() &&
      this.text().trim().length >= MIN_LETTERS &&
      this.suggestions().length === 0,
  );
  // Las opciones (mi ubicación, el mapa, quitarla) en vez de sugerencias:
  // sin texto o con la dirección que ya tenía el campo, sin tocar
  readonly isShowingOptions = computed(() => {
    const text = this.text();
    return text.trim().length === 0 || text === this.initialText;
  });

  protected readonly locateIcon = locateOutline;
  protected readonly mapIcon = mapOutline;
  protected readonly placeIcon = locationOutline;
  protected readonly locatedIcon = navigateCircleOutline;
  protected readonly clearIcon = closeCircleOutline;
  // Borrar el texto: el círculo gris de los buscadores del móvil, distinto de
  // la ✕ de la cabecera, que cierra la ventana
  protected readonly clearTextIcon = closeCircle;

  private readonly searchbar = viewChild(IonSearchbar);
  private readonly queries = new Subject<string>();

  constructor() {
    streamSuggestions(this.queries, this.places, () =>
      this.message.set(translate('screens.placeField.unavailable')),
    )
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((suggestions) => {
        this.suggestions.set(suggestions);
        this.isSearching.set(false);
      });
  }

  // La dirección que había, en el buscador, y debajo las opciones; las
  // sugerencias, al cambiarla
  ngOnInit(): void {
    this.text.set(this.initialText);
  }

  // Ya abierta: el teclado listo para escribir
  ionViewDidEnter(): void {
    void this.searchbar()?.setFocus();
  }

  handleInput(text: string): void {
    this.text.set(text);
    this.message.set(null);
    const query = text.trim();
    if (query !== this.lastQuery) {
      this.lastQuery = query;
      this.isSearching.set(query.length >= MIN_LETTERS);
    }
    this.queries.next(text);
  }

  // Una calle sin número no se elige: se escribe con la coma para seguir con
  // el número (el teclado sigue abierto) y se pide
  async handleSelect(suggestion: PlaceSuggestion): Promise<void> {
    if (!hasPortalNumber(suggestion.name)) {
      this.handleInput(`${suggestion.name}, `);
      await this.searchbar()?.setFocus();
      // El aviso, después de que el lector lea el campo: si no, lo corta
      setTimeout(() => this.streetWithoutNumber.set(suggestion.name), ASK_NUMBER_DELAY_MS);
      return;
    }
    await this.modalController.dismiss(suggestion, 'suggestion' satisfies PlaceSearchRole);
  }

  // Con el permiso ya dado, busca la dirección y la enseña para confirmarla;
  // sin él, el campo abre la ventana que lo explica y lo pide
  async handleLocate(): Promise<void> {
    if ((await this.location.checkPermission()) !== 'granted') {
      await this.modalController.dismiss(null, 'locate' satisfies PlaceSearchRole);
      return;
    }
    this.message.set(null);
    this.located.set(null);
    this.status.set(translate('screens.placeField.buscandoUbicacion'));
    try {
      const place = await this.places.reverse(await this.location.getCurrentPoint());
      if (place.isCovered) {
        this.located.set(place);
      } else {
        this.message.set(
          translate('screens.placeField.aunLlegamosEsperamosTener', {
            municipality: place.municipality,
          }),
        );
      }
    } catch (error) {
      this.message.set(
        error instanceof LocationError
          ? LOCATION_MESSAGES[error.reason]
          : translate('screens.placeField.unavailable'),
      );
    } finally {
      this.status.set(null);
    }
  }

  handleUseLocated(place: Place): Promise<boolean> {
    return this.modalController.dismiss(place, 'place' satisfies PlaceSearchRole);
  }

  handleMap(): Promise<boolean> {
    return this.modalController.dismiss(null, 'map' satisfies PlaceSearchRole);
  }

  // Dejar el campo vacío (en el móvil no se puede borrar escribiendo)
  handleClear(): Promise<boolean> {
    return this.modalController.dismiss(null, 'clear' satisfies PlaceSearchRole);
  }

  handleClose(): Promise<boolean> {
    return this.modalController.dismiss(null, 'cancel');
  }
}
