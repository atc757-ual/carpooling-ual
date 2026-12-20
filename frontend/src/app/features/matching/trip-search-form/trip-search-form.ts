import { translate, TranslocoPipe } from '@jsverse/transloco';
import { Co2Source } from '../../../shared/components/ui/co2-source/co2-source';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { interval, map } from 'rxjs';
import { IonButton, IonIcon } from '@ionic/angular';
import { alertCircleOutline, leafOutline, searchOutline } from 'ionicons/icons';
import { SearchPlace, TripSearch } from '../../../core/models/trip-search.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { PlatformSettingsService } from '../../../core/services/settings/platform-settings.service';
import { DatetimeField } from '../../../shared/components/ui/datetime-field/datetime-field';
import { SeatStepper } from '../../../shared/components/ui/seat-stepper/seat-stepper';
import { toIsoDate } from '../../../shared/utils/date.util';
import { missingRouteText, RouteFields } from '../route-fields/route-fields';
import { DEFAULT_RANGE_MIN, MARGINS, MAX_SEATS, MIN_SEATS } from '../trip-search';
import { TimeRangeField } from '../time-range-field/time-range-field';
import { TripSearchStateService } from '../trip-search-state.service';
import { estimateTripImpact } from '../trip-impact';
import { appLocale } from '../../../core/i18n/app-locale';
import { RouteBanner } from '../../../shared/components/ui/route-banner/route-banner';

// La hora por defecto: dentro de media hora, de 5 en 5 minutos como el
// selector
const LEAD_MINUTES = 30;
const MINUTE_STEP = 5;
const LAST_TIME = '23:55';
const DEFAULT_MARGIN = 20;
const ALLOWED_MARGINS: ReadonlySet<number> = new Set(MARGINS);
const MINUTES_PER_DAY = 24 * 60;

export type TimeType = 'arrival' | 'departure';

// Dentro de media hora (o de los minutos indicados), redondeada hacia arriba a
// los 5 minutos (a las 10:52, las 11:25); a última hora del día se queda en
// las 23:55 para no saltar a mañana
export function getDefaultTime(now: Date, leadMinutes = LEAD_MINUTES): string {
  const minutes =
    Math.ceil((now.getHours() * 60 + now.getMinutes() + leadMinutes) / MINUTE_STEP) * MINUTE_STEP;
  return minutes >= MINUTES_PER_DAY ? LAST_TIME : shiftTime('00:00', minutes);
}

// La primera hora que se puede elegir ese día: hoy, dentro de media hora
// (como la hora por defecto), redondeada hacia arriba a los 5 minutos; otro
// día, sin límite (null). La media hora es una decisión de interfaz, sin
// fuente: el límite real es el cierre de solicitudes (10 min antes de salir),
// y con menos margen no daría tiempo a llegar a ningún viaje
export function earliestTime(date: string | undefined, now = new Date()): string | null {
  return date === toIsoDate(now) ? getDefaultTime(now) : null;
}

// Dentro de un mes (el último día que se puede elegir)
function inOneMonth(): Date {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  return date;
}

// «08:00» ± minutos, en el mismo formato y dentro del día
export function shiftTime(time: string, minutes: number): string {
  const [hours, mins] = time.split(':').map(Number);
  const total =
    (((hours * 60 + mins + minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// Búsqueda de viajes (pasajero): trayecto (una dirección elegida de las
// sugerencias y un parking del campus; por defecto, hacia el campus, y el
// botón de cambiar le da la vuelta), fecha (de hoy a dentro de un mes), hora
// (de llegada al campus o de salida del campus), margen y plazas. Debajo, qué
// viajes se verán. Al buscar guarda la búsqueda (TripSearchStateService,
// compartida con Buscar) y lleva a la pestaña Buscar, donde se muestran los
// resultados. Sale relleno con la última búsqueda y la sigue: en Inicio,
// aunque la pestaña ya esté abierta, se rellena con lo buscado en Buscar
@Component({
  selector: 'app-trip-search-form',
  imports: [
    RouteBanner,
    Co2Source,
    ReactiveFormsModule,
    IonButton,
    IonIcon,
    DatetimeField,
    TimeRangeField,
    RouteFields,
    SeatStepper,
    TranslocoPipe,
  ],
  templateUrl: './trip-search-form.html',
  styleUrl: './trip-search-form.scss',
})
export class TripSearchForm {
  private readonly router = inject(Router);
  private readonly searchState = inject(TripSearchStateService);
  private readonly places = inject(PlacesService);
  private readonly auth = inject(AuthService);

  // Avisa de cada búsqueda (en Buscar, para cerrar el formulario aunque se
  // repita la misma)
  readonly searched = output<TripSearch>();

  // «Nueva búsqueda» junto a «Buscar viaje»: solo donde se pide (Buscar) y
  // con una búsqueda guardada que borrar
  readonly showNewSearch = input(false);
  // La franja de la ruta encima de los campos (escritorio); en la ventana de
  // «Editar búsqueda» sobra
  readonly showIllustration = input(true);
  readonly canStartOver = computed(
    () => this.showNewSearch() && this.searchState.search() !== null,
  );

  // Un computed: solo avisa si cambia el número, no con cada cambio del usuario
  // (editar el nombre no debe tocar el margen)
  private readonly defaultMargin = computed(() => {
    const userTolerance = this.auth.currentUser()?.timeToleranceMin;
    return typeof userTolerance === 'number' && ALLOWED_MARGINS.has(userTolerance)
      ? userTolerance
      : DEFAULT_MARGIN;
  });

  readonly form = inject(NonNullableFormBuilder).group({
    // La dirección de fuera del campus (origen al ir, destino al volver),
    // elegida de las sugerencias; null mientras no se elige
    place: new FormControl<SearchPlace | null>(null, Validators.required),
    // Id del parking del campus (el primero, en cuanto llegan)
    parking: ['', Validators.required],
    isToCampus: [true],
    // Hoy, dentro de media hora
    date: [toIsoDate(new Date())],
    margin: [this.defaultMargin()],
    // Al ir, la llegada más tarde; al volver, la salida más temprana. El
    // otro lado del rango, range minutos antes (al ir) o después (al volver)
    // Vacía al empezar: la elige el pasajero (con una hora ya puesta, se busca
    // sin mirarla)
    time: ['', Validators.required],
    range: [DEFAULT_RANGE_MIN],
    seats: [MIN_SEATS, [Validators.required, Validators.min(MIN_SEATS), Validators.max(MAX_SEATS)]],
  });

  // El formulario no es un signal: su valor, para el resumen y el sentido
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  readonly isToCampus = computed(() => this.value().isToCampus ?? true);

  // «Buscar viaje» está siempre activo: al pulsarlo sin el trayecto completo,
  // los campos que faltan se ponen en rojo y la alerta de encima dice cuáles
  readonly hasTriedSubmit = signal(false);
  // Cuántas veces se ha intentado: cada una sacude los campos que faltan
  readonly submitAttempts = signal(0);
  // Lo que falta: el trayecto y, después, la hora
  readonly missingRoute = computed(() => {
    if (!this.hasTriedSubmit()) {
      return null;
    }
    const route = missingRouteText(this.value());
    const timeKey = this.isToCampus()
      ? 'search.missing.arrivalTime'
      : 'search.missing.departureTime';
    const time = this.value().time ? null : translate(timeKey);
    return [route, time].filter(Boolean).join(' ') || null;
  });
  readonly isTimeMissing = computed(() => this.hasTriedSubmit() && !this.value().time);

  // Lo que importa del horario: al ir, a qué hora se llega; al volver, a qué
  // hora se sale (cuando acaban las clases)
  readonly timeType = computed<TimeType>(() => (this.isToCampus() ? 'arrival' : 'departure'));

  // «0,7»: con coma decimal, en español
  protected formatDecimal(value: number): string {
    return value.toLocaleString(appLocale());
  }

  protected readonly minDate = toIsoDate(new Date());
  // La hora actual, al minuto: con el formulario abierto un rato, la primera
  // hora que se puede elegir hoy avanza sola
  private readonly now = toSignal(interval(60_000).pipe(map(() => new Date())), {
    initialValue: new Date(),
  });
  // Hoy, la rueda de la hora desactiva las que ya han pasado; otro día, todas
  protected readonly minTime = computed(() => {
    const { date } = this.value();
    const earliest = earliestTime(date, this.now());
    return earliest ? `${date}T${earliest}` : undefined;
  });
  protected readonly maxDate = toIsoDate(inOneMonth());
  protected readonly parkings = this.places.parkings;

  // Lo que se ahorra dejando el coche en casa en este trayecto (aproximado:
  // ver trip-impact.ts). Con la dirección y el parking elegidos
  readonly impact = computed(() => {
    const { place, parking } = this.value();
    const campus = this.parkings().find(({ id }) => id === parking);
    return place && campus
      ? estimateTripImpact(place.coordinates, campus.location.coordinates)
      : null;
  });
  // La forma de elegir el rango de horas que tiene puesta el panel
  protected readonly rangeMode = computed(() =>
    this.settings.hasValue()
      ? (this.settings.value().searchRangeControl ?? 'question')
      : 'question',
  );
  protected readonly minSeats = MIN_SEATS;
  // Las plazas que se pueden pedir: las que permite el panel (desde el
  // 03/12/2026, 1: cada persona la suya). Mientras no llegan, o si no se
  // pueden leer, 1, lo mismo que la API
  private readonly platformSettings = inject(PlatformSettingsService);
  private readonly settings = resource({ loader: () => this.platformSettings.get() });
  protected readonly maxSeats = computed(() =>
    this.settings.hasValue()
      ? Math.min(this.settings.value().maxSeatsPerRequest ?? MIN_SEATS, MAX_SEATS)
      : MIN_SEATS,
  );
  // Con 1, el selector de plazas no se enseña (no hay nada que elegir)
  protected readonly canChooseSeats = computed(() => this.maxSeats() > MIN_SEATS);
  protected readonly impactIcon = leafOutline;
  protected readonly searchIcon = searchOutline;
  protected readonly alertIcon = alertCircleOutline;

  constructor() {
    // Con la última búsqueda, o vacío si no hay (nueva búsqueda)
    effect(() => {
      const search = this.searchState.search();
      untracked(() => this.fill(search));
    });

    // Una búsqueda recordada con más plazas de las que ahora se pueden pedir
    // baja al máximo (si no, la API la rechazaría al pedir plaza)
    effect(() => {
      const maxSeats = this.maxSeats();
      const { seats } = this.value();
      if (seats && Number(seats) > maxSeats) {
        untracked(() => this.form.controls.seats.setValue(maxSeats));
      }
    });

    // Hoy, una hora ya pasada (al cambiar la fecha a hoy o al recuperar una
    // búsqueda antigua) sube a la primera que se puede elegir, dentro de media
    // hora
    effect(() => {
      const { date, time } = this.value();
      const earliest = earliestTime(date, this.now());
      if (earliest && time && time < earliest) {
        untracked(() => this.form.controls.time.setValue(earliest));
      }
    });

    // Al cambiar la tolerancia en Mi perfil, el margen la toma (también si hay
    // una búsqueda recordada), salvo que se haya cambiado a mano en el
    // formulario. La primera vez no: al abrir manda la búsqueda recordada o,
    // sin ella, ya es la tolerancia (fill)
    let isFirstMargin = true;
    effect(() => {
      const margin = this.defaultMargin();
      if (isFirstMargin) {
        isFirstMargin = false;
        return;
      }
      untracked(() => {
        if (!this.form.controls.margin.dirty) {
          this.form.controls.margin.setValue(margin);
        }
      });
    });
  }

  // Limpiar: olvida la búsqueda (también en Buscar) y deja el formulario como
  // nuevo (aunque no se hubiera buscado lo escrito)
  clear(): void {
    this.hasTriedSubmit.set(false);
    this.searchState.clear();
    this.fill(null);
  }

  private fill(search: TripSearch | null): void {
    if (!search) {
      this.form.reset();
      this.form.patchValue({
        date: toIsoDate(new Date()),
        time: '',
        margin: this.defaultMargin(),
        range: DEFAULT_RANGE_MIN,
      });
      return;
    }
    const { direction, parking, ...values } = search;
    this.form.patchValue({
      ...values,
      range: search.range ?? DEFAULT_RANGE_MIN,
      parking: parking.id,
      isToCampus: direction === 'to-campus',
    });
  }

  async handleSubmit(): Promise<void> {
    const { place, parking: parkingId, isToCampus, seats, ...values } = this.form.getRawValue();
    const parking = this.parkings().find(({ id }) => id === parkingId);
    if (this.form.invalid || !place || !parking) {
      this.hasTriedSubmit.set(true);
      this.submitAttempts.update((count) => count + 1);
      this.form.markAllAsTouched();
      return;
    }
    const search: TripSearch = {
      ...values,
      place,
      parking: { id: parking.id, name: parking.name },
      direction: isToCampus ? 'to-campus' : 'from-campus',
      seats: Number(seats),
    };
    this.searchState.set(search);
    this.searched.emit(search);
    await this.router.navigate(['/tabs/search/results']);
  }
}
