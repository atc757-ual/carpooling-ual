import { translate, TranslocoPipe } from '@jsverse/transloco';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { IonIcon, IonInput, ModalController } from '@ionic/angular';
import { Combobox, ComboboxState } from '../../../shared/components/ui/combobox/combobox';
import { CampusParking } from '../../../core/models/place.model';
import { presentOverParent } from '../../../shared/utils/modal-stack.util';
import {
  checkmark,
  closeCircleOutline,
  locationOutline,
  mapOutline,
  radioButtonOnOutline,
  swapHorizontal,
} from 'ionicons/icons';
import { EMPTY, fromEvent, map, startWith, switchMap } from 'rxjs';
import { SearchPlace } from '../../../core/models/trip-search.model';
import { rethrowUnlessApiError } from '../../../core/models/api-error.model';
import { LocationError, LocationService } from '../../../core/services/location/location.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { CAMPUS_NAME } from '../campus';
import { ParkingSheet } from '../parking-sheet/parking-sheet';
import { PlaceField } from '../place-field/place-field';
import { distanceKm } from '../trip-impact';

// A menos de esta distancia de un parking, se está en el campus
const AT_CAMPUS_KM = 1;

// Los controles del trayecto dentro del formulario de quien lo usa
export interface RouteControls {
  // La dirección de fuera del campus (origen al ir, destino al volver),
  // elegida de las sugerencias; null mientras no se elige
  place: FormControl<SearchPlace | null>;
  // Id del parking del campus (vacío hasta que se elige: cada uno sabe a
  // cuál va)
  parking: FormControl<string>;
  isToCampus: FormControl<boolean>;
}

// Trayecto de Buscar y Publicar: una dirección y un parking del campus. Al
// ir, la dirección es el origen; al volver («Cambiar sentido»), el destino.
// En el móvil, «Cambiar sentido» es un enlace junto a la etiqueta; con sitio,
// un botón gris entre los dos campos. Con el permiso de ubicación ya
// concedido rellena el origen con la dirección del momento y, si se está en
// el campus, propone volver a casa
// Como en el campo de dirección: por debajo, el móvil
const DESKTOP_QUERY = '(min-width: 768px)';

// Qué falta del trayecto para enviar, para la alerta junto al botón («Falta
// elegir el origen y el destino.»), con los nombres según el sentido; null si
// no falta nada
export function missingRouteText(route: {
  place?: unknown;
  parking?: string | null;
  isToCampus?: boolean | null;
}): string | null {
  const isToCampus = route.isToCampus ?? true;
  // Al ir, la dirección es el origen y el parking el destino; al volver, al revés
  const isMissing = {
    origin: isToCampus ? !route.place : !route.parking,
    destination: isToCampus ? !route.parking : !route.place,
  };
  // Siempre en el orden del trayecto: el origen antes que el destino
  const missing = (['origin', 'destination'] as const).filter((role) => isMissing[role]);
  if (missing.length === 0) return null;
  const fields = missing.map((role) => translate(`search.missing.${role}`));
  return translate('search.missing.text', {
    fields: fields.join(translate('search.missing.and')),
  });
}

const SHAKE_FRAMES: Keyframe[] = [
  { transform: 'translateX(0)' },
  { transform: 'translateX(-4px)' },
  { transform: 'translateX(4px)' },
  { transform: 'translateX(-4px)' },
  { transform: 'translateX(4px)' },
  { transform: 'translateX(0)' },
];

// Lo que ofrece el desplegable del parking en escritorio
type ParkingOption = { kind: 'parking'; parking: CampusParking } | { kind: 'map' | 'clear' };

@Component({
  selector: 'app-route-fields',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    IonIcon,
    IonInput,
    Combobox,
    PlaceField,
    TranslocoPipe,
  ],
  templateUrl: './route-fields.html',
  styleUrl: './route-fields.scss',
})
export class RouteFields implements OnInit {
  private readonly places = inject(PlacesService);
  private readonly location = inject(LocationService);
  private readonly modalController = inject(ModalController);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly placeField = viewChild(PlaceField);

  // Los controles del formulario de quien lo usa (form.controls)
  readonly controls = input.required<RouteControls>();
  // La etiqueta «Trayecto»: sin ella cuando el paso ya se llama así (Publicar)
  readonly showLabel = input(true);
  // Tras intentar enviar sin algo: los campos que faltan, con el borde rojo
  // (sin texto debajo: qué falta lo dice la alerta junto al botón)
  readonly showErrors = input(false);
  // Cada intento de enviar sin el trayecto (sube de uno en uno): los campos
  // que faltan se sacuden un instante. Sin movimiento si el sistema lo pide
  readonly errorAttempt = input(0);

  // La ubicación del momento está en el campus: lo más seguro es que vuelva a
  // casa, y se le propone cambiar el sentido
  readonly isAtCampus = signal(false);

  // Los controles no son signals: el sentido, para la plantilla
  readonly isToCampus = toSignal(
    toObservable(this.controls).pipe(
      switchMap(({ isToCampus }) => isToCampus.valueChanges.pipe(startWith(isToCampus.value))),
    ),
    { initialValue: true },
  );
  // El parking elegido (id; vacío sin elegir)
  private readonly parkingId = toSignal(
    toObservable(this.controls).pipe(
      switchMap(({ parking }) => parking.valueChanges.pipe(startWith(parking.value))),
    ),
    { initialValue: '' },
  );
  // Hay parking elegido (sin él, no hay nada que ver en el mapa)
  readonly hasParking = computed(() => Boolean(this.parkingId()));
  // «Campus UAL · Parking P1 (Sur)», lo que enseña el campo en el móvil
  readonly parkingLabel = computed(() => {
    const parking = this.parkings().find(({ id }) => id === this.parkingId());
    return parking ? `${CAMPUS_NAME} · ${parking.name}` : '';
  });

  protected readonly parkings = this.places.parkings;
  protected readonly mapIcon = mapOutline;
  protected readonly clearIcon = closeCircleOutline;
  protected readonly checkIcon = checkmark;
  protected readonly campusName = CAMPUS_NAME;
  protected readonly originIcon = radioButtonOnOutline;
  protected readonly destinationIcon = locationOutline;
  protected readonly swapIcon = swapHorizontal;
  private readonly desktopQuery = globalThis.matchMedia?.(DESKTOP_QUERY);
  protected readonly isMobile = toSignal(
    this.desktopQuery
      ? fromEvent<MediaQueryListEvent>(this.desktopQuery, 'change').pipe(
          map(({ matches }) => !matches),
        )
      : EMPTY,
    { initialValue: this.desktopQuery ? !this.desktopQuery.matches : false },
  );

  // Solo con el foco en el campo: sin él, la lista no se abre al cargar
  readonly isParkingFocused = signal(false);
  // Escritorio: el desplegable del parking, como el de la dirección con
  // sugerencias: primero los parkings y debajo verlos en el mapa y, con uno
  // elegido, quitarlo
  readonly parkingOptions = computed<ParkingOption[]>(() => {
    if (this.isMobile() || !this.isParkingFocused()) {
      return [];
    }
    const fixed: ParkingOption[] = this.hasParking()
      ? [{ kind: 'map' }, { kind: 'clear' }]
      : [{ kind: 'map' }];
    return [...this.parkings().map((parking) => ({ kind: 'parking' as const, parking })), ...fixed];
  });
  // Ninguna sale resaltada: es un campo de solo lectura y Tab solo pasa al
  // siguiente; con ↓ se entra en la lista
  readonly parkingCombobox = new ComboboxState(
    () => this.parkingOptions().length,
    (index) => void this.handleParkingOption(this.parkingOptions()[index]),
    () => false,
  );

  constructor() {
    effect(() => {
      if (this.errorAttempt() > 0) {
        untracked(() => this.shakeMissing());
      }
    });
  }

  // Una sacudida corta (4px a cada lado, 300ms) en los campos que faltan
  private shakeMissing(): void {
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const { place, parking } = this.controls();
    const host = this.host.nativeElement;
    const fields = [
      place.value ? null : host.querySelector<HTMLElement>('app-place-field ion-input'),
      parking.value ? null : host.querySelector<HTMLElement>('.route-fields__parking-input'),
    ];
    for (const field of fields) {
      field?.animate?.(SHAKE_FRAMES, { duration: 300, easing: 'ease-in-out' });
    }
  }

  ngOnInit(): void {
    void this.prefillOrigin();
  }

  // Ahorra escribir el origen: con el permiso de ubicación YA concedido (no se
  // pide al abrir), sin dirección elegida y yendo al campus, rellena el campo
  // con la dirección del momento. Si está en el campus (a menos de 1 km de un
  // parking), no lo rellena: propone volver a casa. La ubicación no se guarda
  private async prefillOrigin(): Promise<void> {
    // Sin los parkings (la API no responde) se sigue, sin mirar si está en el
    // campus: se vuelven a pedir al abrir la lista
    await this.places.loadParkings().catch(rethrowUnlessApiError);
    // Solo se rellena al ir al campus y sin una dirección elegida
    if (
      this.controls().place.value ||
      !this.controls().isToCampus.value ||
      (await this.location.checkPermission()) !== 'granted'
    ) {
      return;
    }
    // Sin ubicación (sin señal o el sistema no la da): el campo, vacío
    const point = await this.location.getCurrentPoint().catch((error: unknown) => {
      if (error instanceof LocationError) {
        return null;
      }
      throw error;
    });
    if (!point) {
      return;
    }
    const isAtCampus = this.parkings().some(
      ({ location }) => distanceKm(point, location.coordinates) < AT_CAMPUS_KM,
    );
    if (isAtCampus) {
      this.isAtCampus.set(true);
      return;
    }
    await this.placeField()?.fillQuietly(point);
  }

  // «¿Vuelves a casa?»: cambia el sentido y deja de proponerlo
  handleGoHome(): void {
    this.isAtCampus.set(false);
    this.handleSwap();
  }

  // Cambia el sentido: ir al campus o volver de él
  handleSwap(): void {
    const { isToCampus } = this.controls();
    isToCampus.setValue(!isToCampus.value);
  }

  protected isPlaceInvalid(): boolean {
    return this.showErrors() && !this.controls().place.value;
  }

  protected isParkingInvalid(): boolean {
    return this.showErrors() && !this.parkingId();
  }

  // Móvil: los parkings en una ventana desde abajo, como las demás
  async handleOpenParkings(role: 'origin' | 'destination'): Promise<void> {
    await this.openParkings(translate(`labels.forms.${role}`), false);
  }

  // El campo: en el móvil abre la hoja; en escritorio, el desplegable
  handleParkingClick(role: 'origin' | 'destination'): void {
    if (this.isMobile()) {
      void this.handleOpenParkings(role);
    } else {
      this.parkingCombobox.reset();
    }
  }

  protected async handleParkingOption(option: ParkingOption | undefined): Promise<void> {
    this.parkingCombobox.dismiss();
    switch (option?.kind) {
      case 'parking':
        this.setParking(option.parking.id);
        break;
      case 'clear':
        this.setParking('');
        break;
      case 'map':
        // Al cerrarse, Ionic devuelve el foco al campo y el desplegable se
        // abre: con ✕ se queda abierto (sigue eligiendo); elegido en el mapa,
        // se cierra
        if (await this.handleViewParking()) {
          this.parkingCombobox.dismiss();
        }
        break;
    }
  }

  protected parkingOptionKey(option: ParkingOption): string {
    return option.kind === 'parking' ? option.parking.id : option.kind;
  }

  private setParking(id: string): void {
    const { parking } = this.controls();
    parking.setValue(id);
    parking.markAsDirty();
    parking.markAsTouched();
  }

  // Escritorio, «Ver mapa del campus»: la misma ventana de los parkings, ya
  // en el mapa (el desplegable ya se ha cerrado). Tocar uno lo elige
  async handleViewParking(): Promise<boolean> {
    return this.openParkings(translate('search.campusParkings'), true);
  }

  // La ventana de los parkings (ParkingSheet): una sola, con la lista o el
  // mapa. Lo elegido (o quitarlo) pasa al campo
  // Devuelve si se ha elegido uno
  private async openParkings(title: string, startOnMap: boolean): Promise<boolean> {
    await this.places.loadParkings().catch(rethrowUnlessApiError);
    const modal = await this.modalController.create({
      component: ParkingSheet,
      componentProps: {
        title,
        startOnMap,
        parkings: this.parkings(),
        selectedId: this.controls().parking.value,
      },
      // El marco de las demás ventanas: en el móvil, pegada abajo y tan alta
      // como lo que enseña
      cssClass: 'info-dialog',
    });
    await presentOverParent(modal, this.host.nativeElement);
    const { data, role } = await modal.onDidDismiss<string | null>();
    if (role === 'select' && data) {
      this.setParking(data);
    } else if (role === 'clear') {
      this.setParking('');
    }
    this.controls().parking.markAsTouched();
    return role === 'select';
  }
}
