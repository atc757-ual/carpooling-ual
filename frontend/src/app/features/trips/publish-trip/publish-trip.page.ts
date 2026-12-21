import { translate, TranslocoPipe } from '@jsverse/transloco';
import { Co2Source } from '../../../shared/components/ui/co2-source/co2-source';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  OnInit,
  resource,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonContent,
  IonIcon,
  IonSpinner,
  ModalController,
} from '@ionic/angular';
import {
  alertCircleOutline,
  carOutline,
  checkmarkCircle,
  checkmarkCircleOutline,
  chevronBackOutline,
  chevronForwardOutline,
  leafOutline,
} from 'ionicons/icons';
import { map } from 'rxjs';
import {
  ApiError,
  fallbackOnApiError,
  rethrowUnlessApiError,
} from '../../../core/models/api-error.model';
import {
  PickupMode,
  PublishedTrip,
  PublishingStatus,
  Vehicle,
} from '../../../core/models/driver.model';
import { SearchPlace } from '../../../core/models/trip-search.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { DriverService } from '../../../core/services/drivers/driver.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { CelebrationService } from '../../../core/services/ui/celebration.service';
import { PermissionPromptsService } from '../../../core/services/push/permission-prompts.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { PublishDraftService } from '../../../core/services/trips/publish-draft.service';
import { DatetimeField } from '../../../shared/components/ui/datetime-field/datetime-field';
import { RouteTimeline } from '../../../shared/components/ui/route-timeline/route-timeline';
import { QuickFaqs } from '../../../shared/components/ui/quick-faqs/quick-faqs';
import { StepIndicator } from '../../../shared/components/ui/step-indicator/step-indicator';
import { missingRouteText, RouteFields } from '../../matching/route-fields/route-fields';
import { estimateDurationMin } from '../../matching/trip-impact';
import {
  RoutePoint,
  TripRouteMap,
} from '../../../shared/components/ui/trip-route-map/trip-route-map';
import { TripRoute } from '../../../core/models/trip-route.model';

import { DeclarationField } from '../declaration-field/declaration-field';
import {
  DEFAULT_PICKUP_DISTANCE_M,
  PickupModeControls,
  PickupModeField,
} from '../pickup-mode-field/pickup-mode-field';
import { PublishNextSteps } from '../publish-next-steps/publish-next-steps';
import { VehiclePicker } from '../vehicle-picker/vehicle-picker';
import { ReturnTripControls, ReturnTripField } from '../return-trip-field/return-trip-field';
import { RepeatDaysControls, RepeatDaysField } from '../repeat-days-field/repeat-days-field';
import {
  publishErrorMessage,
  repeatDatesFor,
  repeatDatesLabel,
  totalTrips,
} from '../repeat-days-field/repeat-days';
import { PlatformSettingsService } from '../../../core/services/settings/platform-settings.service';
import { AutoAcceptField } from '../auto-accept-field/auto-accept-field';
import {
  defaultReturnTime,
  isReturnBeforeArrival,
  toReturnTripRequest,
} from '../return-trip-field/return-trip';
import { withDeclarations } from '../with-declarations';
import {
  buildStops,
  estimateDepartureAt,
  estimateDepartureTime,
  estimateDetourBudget,
  estimateDriverImpact,
  formatDateLabel,
  toPublishTripRequest,
} from './publish-trip.utils';
import { toIsoDate } from '../../../shared/utils/date.util';
import { vehicleDisplayName } from '../../../shared/utils/vehicle-display.util';
import { TravelPreferencesStore } from '../../../core/services/catalogs/travel-preferences.store';
import { VehicleColorsStore } from '../../../core/services/catalogs/vehicle-colors.store';
import { ProfilePreferencesModal } from '../../profile/profile-preferences-modal/profile-preferences-modal';
import { appLocale } from '../../../core/i18n/app-locale';
import { lazyList } from '../../../core/i18n/lazy-labels';
import { localizedComputed } from '../../../core/i18n/localized-computed';

// Plazo mínimo para publicar; el valor inicial se redondea al siguiente
// intervalo de 5 min para mantener al menos 30 min de antelación (como
// MIN_DEPARTURE_LEAD_MIN en el backend).
const PUBLISH_LEAD_MINUTES = 30;
const DEFAULT_TIME_STEP_MINUTES = 5;
export const STEPS: readonly string[] = lazyList([
  'screens.publishSteps.route',
  'screens.publishSteps.vehicle',
  'screens.publishSteps.review',
  'screens.publishSteps.published',
]);
const PUBLISHED_STEP = STEPS.length;
// Espera tras el último cambio antes de guardar el borrador
const DRAFT_SAVE_DELAY_MS = 400;

type LoadState = 'loading' | 'error' | 'ready' | 'suspended';

// Al empezar el viaje va hacia el campus y se elige la llegada: la propuesta
// deja, además de la antelación mínima, un margen para el trayecto y el
// desvío (si no, saldría antes de esa hora)
const DEFAULT_ARRIVAL_MARGIN_MINUTES = 45;

// «08:18» (hora local) de una fecha ISO
function toLocalTime(iso: string): string {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// La hora elegida (la llegada o, desde el campus, la salida) ya pasó o queda
// a menos de la antelación mínima: no se podría publicar
function isTimeGone(date: string, time: string, now = new Date()): boolean {
  const chosen = new Date(`${date}T${time}`).getTime();
  return Number.isNaN(chosen) || chosen - now.getTime() < PUBLISH_LEAD_MINUTES * 60_000;
}

function getDefaultArrival(now = new Date()): { date: string; time: string } {
  const departure = new Date(
    now.getTime() + (PUBLISH_LEAD_MINUTES + 1 + DEFAULT_ARRIVAL_MARGIN_MINUTES) * 60_000,
  );
  const minuteOfDay = departure.getHours() * 60 + departure.getMinutes();
  const roundedMinute =
    Math.ceil(minuteOfDay / DEFAULT_TIME_STEP_MINUTES) * DEFAULT_TIME_STEP_MINUTES;
  departure.setHours(Math.floor(roundedMinute / 60), roundedMinute % 60, 0, 0);
  return {
    date: toIsoDate(departure),
    time: `${String(departure.getHours()).padStart(2, '0')}:${String(departure.getMinutes()).padStart(2, '0')}`,
  };
}

// Publicar viaje (conductor, RF-04) en cuatro pasos (el actual, en la URL:
// ?step=2, para que «Atrás» del navegador vuelva al anterior):
// 1. Trayecto: RouteFields (como en Buscar), fecha, hora y desvío.
// 2. Vehículo: el vehículo (VehiclePicker) y las plazas ofrecidas.
// 3. Revisión: lo que se ahorra, el resumen, la declaración responsable si
//    aún no la ha aceptado (RF-21) y «Publicar viaje».
// 4. Publicado: la enhorabuena, el resumen, «Publicar otro viaje» y «Ver mis
//    viajes» (sin volver a los pasos anteriores).
// A la derecha (en el móvil, al final), las preguntas frecuentes en los pasos
// 1 y 2 y qué pasa después en el 3 y el 4
@Component({
  selector: 'app-publish-trip',
  imports: [
    Co2Source,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonCard,
    IonCardContent,
    IonContent,
    IonIcon,
    IonSpinner,
    DatetimeField,
    DeclarationField,
    PickupModeField,
    ReturnTripField,
    RepeatDaysField,
    AutoAcceptField,
    QuickFaqs,
    RouteFields,
    RouteTimeline,
    StepIndicator,
    TripRouteMap,
    PublishNextSteps,
    VehiclePicker,
    TranslocoPipe,
  ],
  templateUrl: './publish-trip.page.html',
  styleUrls: ['../../tabs/tab-page.scss', './publish-trip.page.scss'],
})
export class PublishTripPage implements OnInit {
  private readonly vehicleColors = inject(VehicleColorsStore);
  private readonly travelPreferences = inject(TravelPreferencesStore);
  private readonly driver = inject(DriverService);
  private readonly platformSettings = inject(PlatformSettingsService);
  private readonly modalController = inject(ModalController);
  private readonly auth = inject(AuthService);
  private readonly places = inject(PlacesService);
  private readonly toast = inject(ToastService);
  private readonly tripsService = inject(TripsService);
  private readonly permissionPrompts = inject(PermissionPromptsService);
  private readonly router = inject(Router);
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly celebration = inject(CelebrationService);
  private readonly publishDraft = inject(PublishDraftService);
  private readonly stepIndicator = viewChild(StepIndicator);
  private readonly initialDeparture = getDefaultArrival();

  readonly loadState = signal<LoadState>('loading');
  // Los vehículos se piden al llegar al paso 2, no antes: el 1 no los necesita
  readonly vehiclesState = signal<LoadState>('loading');
  readonly vehicles = signal<readonly Vehicle[]>([]);
  readonly hasDeclared = signal(false);
  readonly publishingStatus = signal<PublishingStatus | null>(null);
  readonly isSaving = signal(false);
  private accountId = this.auth.currentUser()?.id ?? null;
  private accountGeneration = 0;
  private loadingVehiclesGeneration: number | null = null;
  private hasEntered = false;
  // El viaje recién publicado (pantalla de confirmación)
  readonly published = signal<PublishedTrip | null>(null);

  readonly tripForm = this.formBuilder.group({
    // La dirección de fuera del campus (origen al ir, destino al volver)
    place: new FormControl<SearchPlace | null>(null, Validators.required),
    parking: ['', Validators.required],
    isToCampus: [true],
    date: [this.initialDeparture.date],
    time: [this.initialDeparture.time],
    vehicleId: ['', Validators.required],
    seats: [1, [Validators.required, Validators.min(1)]],
    // Cómo recoge (solo hacia el campus): en el camino o en sus paradas
    pickupMode: new FormControl<PickupMode>('on_route', { nonNullable: true }),
    maxDetourM: [DEFAULT_PICKUP_DISTANCE_M],
    stops: new FormControl<SearchPlace[]>([], { nonNullable: true }),
    // Ida y vuelta (solo al ir al campus): la hora de la vuelta y sus plazas
    hasReturn: [false],
    returnTime: [defaultReturnTime(this.initialDeparture.time)],
    returnSeats: [1, [Validators.required, Validators.min(1)]],
    // Los otros días (viajes recurrentes): días de la semana y hasta cuándo
    isRepeating: [false],
    repeatWeekdays: new FormControl<number[]>([], { nonNullable: true }),
    repeatUntil: [''],
    // Aceptar solas las solicitudes que caben (en Revisión)
    autoAccept: [false],
    declaration: [false],
  });

  protected readonly returnControls: ReturnTripControls = {
    hasReturn: this.tripForm.controls.hasReturn,
    returnTime: this.tripForm.controls.returnTime,
  };

  protected readonly repeatControls: RepeatDaysControls = {
    isRepeating: this.tripForm.controls.isRepeating,
    weekdays: this.tripForm.controls.repeatWeekdays,
    until: this.tripForm.controls.repeatUntil,
  };

  protected readonly pickupControls: PickupModeControls = {
    pickupMode: this.tripForm.controls.pickupMode,
    maxDetourM: this.tripForm.controls.maxDetourM,
    stops: this.tripForm.controls.stops,
  };

  private readonly tripValue = toSignal(this.tripForm.valueChanges, {
    initialValue: this.tripForm.getRawValue(),
  });

  // El paso pedido en la URL, sin pasar del más lejano al que se ha llegado
  // con los botones (rellenar solo el origen o el vehículo no hace avanzar) ni
  // del último posible: sin trayecto no hay paso 2 y sin vehículo no hay 3
  private readonly requestedStep = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map((params) => Number(params.get('step')) || 1)),
    { initialValue: 1 },
  );
  private readonly furthestStep = signal(1);
  // Si ya se miró si había un borrador (hasta entonces no se guarda nada) y si
  // se recuperó uno (el aviso con «Empezar de nuevo»)
  private readonly isDraftReady = signal(false);
  readonly isDraftRestored = signal(false);
  // El borrador tenía una hora que ya ha pasado (o sin la antelación mínima):
  // vuelve al primer paso con otra propuesta y el aviso lo dice
  readonly isDraftTimeReplaced = signal(false);
  readonly step = computed(() => {
    if (this.published()) {
      return PUBLISHED_STEP;
    }
    let reachable = 1;
    if (this.isRouteComplete()) {
      reachable = this.tripValue().vehicleId ? 3 : 2;
    }
    return Math.min(this.requestedStep(), this.furthestStep(), reachable);
  });

  // Un viaje a medio rellenar: algo distinto de como empezó el formulario o
  // pasado el primer paso, y sin publicar. Se compara el valor y no «dirty»:
  // varios campos (cómo recoges, las paradas) cambian por código. Se guarda
  // como borrador en el dispositivo (PublishDraftService)
  private readonly startingValue = signal(JSON.stringify(this.tripForm.getRawValue()));
  private readonly isFormChanged = computed(() => {
    this.tripValue();
    return JSON.stringify(this.tripForm.getRawValue()) !== this.startingValue();
  });
  readonly hasUnsavedChanges = computed(
    () => !this.published() && (this.isFormChanged() || this.step() > 1),
  );

  // Con el origen (o destino) y el parking elegidos se puede pasar al paso 2
  readonly isRouteComplete = computed(() => {
    const { place, parking } = this.tripValue();
    return Boolean(place && parking);
  });
  // «Siguiente» no espera al trayecto: al pulsarlo sin él, los campos que
  // faltan se ponen en rojo y la alerta de encima dice cuáles
  readonly hasTriedNext = signal(false);
  // Cuántas veces se ha intentado: cada una sacude los campos que faltan
  readonly nextAttempts = signal(0);
  readonly missingRoute = computed(() =>
    this.hasTriedNext() ? missingRouteText(this.tripValue()) : null,
  );
  // Hacia el campus se elige la llegada (como en Buscar); desde él, la salida
  readonly isArrivalTime = computed(() => this.tripValue().isToCampus ?? true);
  // Donde se abre el mapa al elegir una parada: la dirección de salida
  // Margen para recoger (desvío máximo del viaje), como lo calcula el backend:
  // con las plazas y los metros, o con las paradas; ya publicado, el suyo
  readonly detourBudget = computed(() => {
    const published = this.published();
    if (published) return published.maxDetourMin;
    const {
      seats = 1,
      pickupMode = 'on_route',
      maxDetourM,
      stops = [],
      isToCampus = true,
    } = this.tripValue();
    return estimateDetourBudget({
      isStops: isToCampus && pickupMode === 'stops',
      offeredSeats: Number(seats),
      maxDetourM,
      stopCount: stops.length,
    });
  });
  readonly tripValueStart = computed(() => this.tripValue().place?.coordinates ?? null);
  // En paradas hace falta al menos una para seguir
  readonly isMissingStops = computed(() => {
    const { isToCampus = true, pickupMode, stops = [] } = this.tripValue();
    return isToCampus && pickupMode === 'stops' && stops.length === 0;
  });
  readonly arrivalTime = computed(() => this.tripValue().time ?? '');
  // La vuelta solo se publica al ir al campus, y sale después de llegar
  readonly hasReturnTrip = computed(() => {
    const { isToCampus = true, hasReturn = false } = this.tripValue();
    return isToCampus && hasReturn;
  });
  readonly isReturnTooEarly = computed(() => {
    const { time = '', returnTime = '' } = this.tripValue();
    return this.hasReturnTrip() && isReturnBeforeArrival(time, returnTime);
  });
  readonly returnSummary = localizedComputed(() => {
    const { returnTime = '', returnSeats = 1 } = this.tripValue();
    if (!this.hasReturnTrip()) {
      return null;
    }
    return translate(
      returnSeats === 1
        ? 'screens.publishTrip.returnSummary.one'
        : 'screens.publishTrip.returnSummary.other',
      { time: returnTime, count: returnSeats },
    );
  });
  // Publicar varios días a la vez: solo si el administrador lo tiene
  // encendido (si no se puede saber, no se ofrece)
  private readonly settings = resource({
    loader: () => this.platformSettings.get().catch(fallbackOnApiError(null)),
  });
  readonly canRepeat = computed(() => this.settings.value()?.multiDayPublishing === true);
  readonly tripValueDate = computed(() => this.tripValue().date ?? '');
  readonly repeatDates = computed(() => {
    const { isRepeating = false, repeatWeekdays = [], repeatUntil = '' } = this.tripValue();
    return this.canRepeat() && isRepeating
      ? repeatDatesFor(this.tripValueDate(), repeatWeekdays, repeatUntil)
      : [];
  });
  // Cuántos viajes se crean, para el botón de la revisión
  readonly publishTripCount = computed(() =>
    totalTrips(this.repeatDates().length, this.hasReturnTrip()),
  );
  // Marcada «Repetir otros días» sin ningún día que salga
  readonly isRepeatEmpty = computed(
    () =>
      this.canRepeat() && Boolean(this.tripValue().isRepeating) && this.repeatDates().length === 0,
  );
  readonly repeatSummary = localizedComputed(() => {
    const dates = this.repeatDates();
    return dates.length > 0 ? repeatDatesLabel(dates) : null;
  });
  // Cómo recoge, en una línea del resumen (desde el campus todos suben allí)
  readonly pickupSummary = localizedComputed(() => {
    const { isToCampus = true, pickupMode, maxDetourM, stops = [] } = this.tripValue();
    if (!isToCampus) {
      return null;
    }
    if (pickupMode === 'stops') {
      return translate(
        stops.length === 1 ? 'screens.publishTrip.stops.one' : 'screens.publishTrip.stops.other',
        { count: stops.length, names: stops.map(({ name }) => name).join(', ') },
      );
    }
    return translate('screens.publishTrip.onRoute', {
      meters: maxDetourM ?? DEFAULT_PICKUP_DISTANCE_M,
    });
  });
  // Ya publicado, las paradas con la hora que calculó el backend
  readonly publishedStops = computed(() =>
    (this.published()?.stops ?? []).map((stop) => ({
      ...stop,
      time: toLocalTime(stop.estimatedAt),
    })),
  );
  // Hacia el campus, la salida aproximada para llegar a tiempo aunque recoja
  // a alguien (null hasta tener el trayecto)
  readonly estimatedDepartureTime = computed(() => {
    const { place, isToCampus = true, time } = this.tripValue();
    const parking = this.selectedParking();
    const maxDetourMin = this.detourBudget();
    return isToCampus && place && parking && time
      ? estimateDepartureTime(place, parking, { time, maxDetourMin })
      : null;
  });
  readonly departureTooSoon = computed(() => {
    return this.isDepartureTooSoon();
  });
  readonly publishingSuspendedUntil = computed(() => {
    const until = this.publishingStatus()?.publishingSuspendedUntil;
    return until && new Date(until).getTime() > Date.now() ? until : null;
  });
  readonly publishingSuspendedUntilLabel = localizedComputed(() => {
    const until = this.publishingSuspendedUntil();
    return until ? new Date(until).toLocaleDateString(appLocale()) : '';
  });
  readonly isSuspended = computed(() => this.publishingSuspendedUntil() !== null);

  // Con la llegada, sobre la salida aproximada (la que calculará el backend),
  // con su fecha: llegar poco después de medianoche es salir el día anterior
  private isDepartureTooSoon(): boolean {
    const departure = this.estimatedDepartureAt()?.getTime();
    return (
      departure !== undefined &&
      !Number.isNaN(departure) &&
      departure - Date.now() < PUBLISH_LEAD_MINUTES * 60_000
    );
  }

  // La salida como fecha: la elegida o, hacia el campus, la aproximada (null
  // mientras falte la fecha, la hora o, hacia el campus, el trayecto)
  private estimatedDepartureAt(): Date | null {
    const { place, date, time, isToCampus = true } = this.tripValue();
    const maxDetourMin = this.detourBudget();
    const parking = this.selectedParking();
    if (!date || !time) {
      return null;
    }
    if (!isToCampus) {
      return new Date(`${date}T${time}`);
    }
    return place && parking
      ? estimateDepartureAt(place, parking, { date, time, maxDetourMin })
      : null;
  }

  readonly selectedVehicle = computed(() =>
    this.vehicles().find(({ id }) => id === this.tripValue().vehicleId),
  );
  readonly needsDeclaration = computed(() => !this.hasDeclared() && !this.tripValue().declaration);

  // Lo que se ahorra si se llenan las plazas: cada pasajero deja su coche en
  // casa (aproximado: ver trip-impact.ts)
  readonly impact = computed(() => {
    const { place, seats = 1 } = this.tripValue();
    const parking = this.selectedParking();
    return place && parking ? estimateDriverImpact(place, parking, seats) : null;
  });

  readonly originPoint = computed<RoutePoint | null>(() => {
    const { place, isToCampus = true } = this.tripValue();
    const parking = this.selectedParking();
    if (!place || !parking) {
      return null;
    }
    return isToCampus
      ? { coordinates: place.coordinates, label: place.name }
      : { coordinates: parking.location.coordinates, label: parking.name };
  });

  readonly destinationPoint = computed<RoutePoint | null>(() => {
    const { place, isToCampus = true } = this.tripValue();
    const parking = this.selectedParking();
    if (!place || !parking) {
      return null;
    }
    return isToCampus
      ? { coordinates: parking.location.coordinates, label: parking.name }
      : { coordinates: place.coordinates, label: place.name };
  });

  readonly osrmRoute = signal<TripRoute | null>(null);
  private routeRequest = 0;
  // Las paradas por las que pasa la ruta (solo al ir al campus, en paradas)
  private readonly previewVia = computed<[number, number][]>(() => {
    const { isToCampus = true, pickupMode, stops = [] } = this.tripValue();
    return isToCampus && pickupMode === 'stops' ? stops.map(({ coordinates }) => coordinates) : [];
  });

  readonly previewRoute = computed<TripRoute | null>(() => {
    const planned = this.osrmRoute();
    if (planned) {
      return planned;
    }
    const origin = this.originPoint();
    const destination = this.destinationPoint();
    if (!origin || !destination) {
      return null;
    }
    const impact = this.impact();
    const durationMin = estimateDurationMin(origin.coordinates, destination.coordinates);
    return {
      tripId: this.published()?.id ?? 'preview',
      distanceKm: impact?.km ?? 0,
      durationMin,
      geometry: {
        type: 'LineString',
        coordinates: [origin.coordinates, destination.coordinates],
      },
      source: 'estimated',
      tripStatus: 'published',
      startedAt: null,
      estimatedArrivalAt: null,
    };
  });

  // Paradas del viaje, con la llegada aproximada: para la revisión y al
  // publicar
  readonly stops = computed(() => {
    const { place, isToCampus = true, time = '' } = this.tripValue();
    const maxDetourMin = this.detourBudget();
    const parking = this.selectedParking();
    // Ya publicado, la salida que calculó el backend con la ruta
    const published = this.published();
    const departureTime = published ? toLocalTime(published.departureAt) : undefined;
    return place && parking
      ? buildStops(place, parking, { isToCampus, time, maxDetourMin, departureTime })
      : null;
  });

  readonly dateLabel = localizedComputed(() => formatDateLabel(this.tripValue().date ?? ''));
  // Tus preferencias de viaje (del Perfil), en la revisión: las ven los pasajeros
  readonly myPreferences = computed(() =>
    this.travelPreferences.format(this.auth.currentUser()?.preferences),
  );

  async handleEditPreferences(): Promise<void> {
    const modal = await this.modalController.create({
      component: ProfilePreferencesModal,
      cssClass: 'info-dialog',
      componentProps: { user: this.auth.currentUser() },
    });
    await modal.present();
  }

  // «Atrás, volver a Trayecto»: el paso anterior, por su nombre (al publicar,
  // no hay)
  readonly previousStep = computed(() => {
    const step = this.step();
    return step > 1 && step < PUBLISHED_STEP ? { number: step - 1, name: STEPS[step - 2] } : null;
  });

  constructor() {
    // El borrador sigue a lo que se escribe y al paso (un momento después del
    // último cambio); sin nada a medio rellenar (publicado, descartado o como
    // al empezar), se borra. No antes de recuperar el que hubiera
    effect((onCleanup) => {
      this.tripValue();
      const step = this.step();
      const hasDraft = this.hasUnsavedChanges();
      if (!this.isDraftReady()) {
        return;
      }
      const timer = setTimeout(
        () => void untracked(() => this.storeDraft(hasDraft, step)),
        DRAFT_SAVE_DELAY_MS,
      );
      onCleanup(() => clearTimeout(timer));
    });

    // Mientras no se tocan, la vuelta sale 6 h después de llegar y lleva las
    // mismas plazas que la ida
    const { time, seats, returnTime, returnSeats } = this.tripForm.controls;
    time.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (returnTime.pristine && value) {
        returnTime.setValue(defaultReturnTime(value));
      }
    });
    seats.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (returnSeats.pristine) {
        returnSeats.setValue(value);
      }
    });

    // La ruta de la vista previa; en paradas, pasando por ellas (como se
    // publicará). Si llega la respuesta de una petición anterior, se ignora
    effect(() => {
      const origin = this.originPoint();
      const destination = this.destinationPoint();
      const via = this.previewVia();
      if (!origin || !destination) {
        this.osrmRoute.set(null);
        return;
      }
      const request = ++this.routeRequest;
      void this.tripsService
        .planRoute(origin.coordinates, destination.coordinates, via)
        .then((route) => {
          if (request === this.routeRequest) {
            this.osrmRoute.set(route);
          }
        })
        .catch((error: unknown) => {
          // Sin ruta de la API: el mapa, sin línea
          if (request === this.routeRequest) {
            this.osrmRoute.set(null);
          }
          rethrowUnlessApiError(error);
        });
    });

    effect(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      if (userId === this.accountId) {
        return;
      }
      this.accountId = userId;
      this.accountGeneration += 1;
      this.loadingVehiclesGeneration = null;
      this.vehicles.set([]);
      const departure = getDefaultArrival();
      this.tripForm.reset({
        place: null,
        parking: '',
        isToCampus: true,
        date: departure.date,
        time: departure.time,
        vehicleId: '',
        seats: 1,
        pickupMode: 'on_route',
        maxDetourM: DEFAULT_PICKUP_DISTANCE_M,
        stops: [],
        hasReturn: false,
        returnTime: defaultReturnTime(departure.time),
        returnSeats: 1,
        autoAccept: false,
        declaration: false,
      });
      this.markAsStartingValue();
      this.furthestStep.set(1);
      this.hasDeclared.set(false);
      this.publishingStatus.set(null);
      this.published.set(null);
      this.isSaving.set(false);
      this.vehiclesState.set('loading');
      this.loadState.set(userId === null ? 'ready' : 'loading');
      if (userId !== null) {
        void this.load();
      }
    });
  }

  private readonly selectedParking = computed(() =>
    this.parkings().find(({ id }) => id === this.tripValue().parking),
  );

  protected readonly parkings = this.places.parkings;
  protected readonly steps = STEPS;
  protected readonly minDate = toIsoDate(new Date());
  protected readonly icons = {
    car: carOutline,
    impact: leafOutline,
    published: checkmarkCircleOutline,
    declared: checkmarkCircle,
    suspended: alertCircleOutline,
    back: chevronBackOutline,
    next: chevronForwardOutline,
  };

  // Ionic guarda la pantalla: al volver a la pestaña se piden de nuevo el
  // estado del conductor y sus vehículos, que pueden haber cambiado en Mi
  // perfil. La primera vez los pide ngOnInit
  ionViewWillEnter(): void {
    if (this.hasEntered) {
      void this.load({ isRefresh: true });
    }
    this.hasEntered = true;
  }

  ngOnInit(): void {
    void this.restoreDraft().then(() => this.load());
  }

  // El viaje que se dejó a medias (al recargar, al cerrar la pestaña o la
  // app), en el paso en que se quedó. Sin borrador, desde el primer paso
  private async restoreDraft(): Promise<void> {
    const draft = await this.publishDraft.load();
    if (draft === null) {
      if (this.requestedStep() > 1) {
        await this.goToStep(1, { replaceUrl: true });
      }
    } else {
      this.tripForm.patchValue(draft.value);
      this.isDraftRestored.set(true);
      const { date = '', time = '' } = this.tripForm.getRawValue();
      if (isTimeGone(date, time)) {
        // La ruta, el vehículo y lo demás se quedan; la hora, otra vez la
        // propuesta, y desde el primer paso, que es donde se elige
        const arrival = getDefaultArrival();
        this.tripForm.patchValue({
          date: arrival.date,
          time: arrival.time,
          returnTime: defaultReturnTime(arrival.time),
        });
        this.isDraftTimeReplaced.set(true);
        await this.goToStep(1, { replaceUrl: true });
      } else {
        await this.goToStep(draft.step, { replaceUrl: true });
      }
    }
    this.isDraftReady.set(true);
  }

  // «Empezar de nuevo»: el formulario como al entrar y el borrador fuera
  async handleDiscardDraft(): Promise<void> {
    this.tripForm.reset(JSON.parse(this.startingValue()) as typeof this.tripForm.value);
    this.isDraftRestored.set(false);
    this.isDraftTimeReplaced.set(false);
    this.hasTriedNext.set(false);
    await this.goToStep(1, { replaceUrl: true });
    this.stepIndicator()?.focusCurrentIfLost();
  }

  private async storeDraft(hasDraft: boolean, step: number): Promise<void> {
    if (!hasDraft) {
      this.isDraftRestored.set(false);
      await this.publishDraft.remove();
      return;
    }
    // La declaración no se guarda: se acepta cada vez, a la vista
    const value: Record<string, unknown> = { ...this.tripForm.getRawValue() };
    delete value['declaration'];
    await this.publishDraft.save({ savedAt: new Date().toISOString(), step, value });
  }

  // Lo que necesita el paso 1 (los parkings) y el estado del conductor (paso 3).
  // La lista de vehículos se pide al entrar en el paso 2 (loadVehicles). Al
  // refrescar, la pantalla se queda como está mientras llegan los datos
  async load({ isRefresh = false } = {}): Promise<void> {
    const generation = this.accountGeneration;
    if (!isRefresh) {
      this.loadState.set('loading');
    }
    try {
      // Sin perfil de conductor (aún sin coche) no hay estado que pedir: el
      // paso 2 empieza por registrar el vehículo
      if (!this.auth.hasProfile('driver')) {
        await this.places.loadParkings();
        if (generation !== this.accountGeneration) {
          return;
        }
        this.hasDeclared.set(false);
        this.vehicles.set([]);
        this.vehiclesState.set('ready');
        this.loadState.set('ready');
        return;
      }
      const [status, publishingStatus] = await Promise.all([
        this.driver.getStatus(),
        this.driver.getPublishingStatus(),
        this.places.loadParkings(),
      ]);
      if (generation !== this.accountGeneration) {
        return;
      }
      this.hasDeclared.set(status.hasLicenseDeclared);
      this.publishingStatus.set(publishingStatus);
      this.loadState.set('ready');
      // Al refrescar, también la lista ya pedida (el resumen de los pasos 3 y 4)
      if (this.step() === 2 || (isRefresh && this.vehiclesState() === 'ready')) {
        await this.loadVehicles({ isRefresh });
      }
    } catch (error) {
      if (generation === this.accountGeneration && !isRefresh) {
        this.loadState.set('error');
      }
      rethrowUnlessApiError(error);
    }
  }

  // La lista de vehículos, al llegar al paso 2. Si falla, la pantalla da un
  // aviso con «Reintentar» en vez de quedarse cargando. Al refrescar una lista
  // ya cargada, no pasa por «Cargando» y, si falla, se queda la que había
  async loadVehicles({ isRefresh = false } = {}): Promise<void> {
    const generation = this.accountGeneration;
    if (
      this.loadingVehiclesGeneration === generation ||
      (this.vehiclesState() === 'ready' && !isRefresh) ||
      !this.auth.hasProfile('driver')
    ) {
      if (!this.auth.hasProfile('driver')) {
        this.vehicles.set([]);
        this.vehiclesState.set('ready');
      }
      return;
    }
    const isSilent = this.vehiclesState() === 'ready';
    this.loadingVehiclesGeneration = generation;
    if (!isSilent) {
      this.vehiclesState.set('loading');
    }
    try {
      const vehicles = await this.driver.listVehicles();
      if (generation === this.accountGeneration) {
        this.vehicles.set(vehicles);
        this.vehiclesState.set('ready');
      }
    } catch (error) {
      if (generation === this.accountGeneration && !isSilent) {
        this.vehiclesState.set('error');
      }
      rethrowUnlessApiError(error);
    } finally {
      if (this.loadingVehiclesGeneration === generation) {
        this.loadingVehiclesGeneration = null;
      }
    }
  }

  // Al paso indicado (1 deja la URL limpia); llegar a él lo deja accesible
  // (también con «Adelante» del navegador). La lista de vehículos se pide al
  // llegar al paso 2, que es el único que la necesita
  goToStep(step: number, { replaceUrl = false } = {}): Promise<boolean> {
    this.furthestStep.update((furthest) => Math.max(furthest, step));
    if (step === 2) {
      void this.loadVehicles();
    }
    return this.router.navigate([], {
      queryParams: { step: step > 1 ? step : null },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  // El botón de cada paso envía el formulario: «Siguiente» (sin trayecto, lo
  // marca en rojo) y, en el último, «Publicar viaje»
  async handleSubmit(): Promise<void> {
    if (this.isSuspended()) {
      return;
    }
    const step = this.step();
    if (step === 3) {
      await this.handlePublish();
      return;
    }
    const { place, parking } = this.tripForm.controls;
    if (step === 1 && (place.invalid || parking.invalid)) {
      this.hasTriedNext.set(true);
      this.nextAttempts.update((count) => count + 1);
      place.markAsTouched();
      return;
    }
    if (
      step === 1 &&
      (this.isDepartureTooSoon() || this.isMissingStops() || this.isReturnTooEarly())
    ) {
      return;
    }
    await this.goToStep(step + 1);
  }

  // «Seat Ibiza · 1234BCD», o solo la matrícula si no tiene modelo
  protected vehicleLabel(vehicle: Vehicle): string {
    return `${vehicleDisplayName(vehicle)} · ${this.vehicleColors.label(vehicle.color)} · ${vehicle.plate}`;
  }

  // «0,7»: con coma decimal, en español
  protected formatDecimal(value: number): string {
    return value.toLocaleString(appLocale());
  }

  private async handlePublish(): Promise<void> {
    // Mientras envía, el botón sigue activo (aria-busy): el segundo clic no hace nada
    if (this.isSaving()) {
      return;
    }
    const { place, ...offer } = this.tripForm.getRawValue();
    const parking = this.selectedParking();
    if (
      this.tripForm.invalid ||
      !place ||
      !parking ||
      this.needsDeclaration() ||
      this.isDepartureTooSoon() ||
      this.isMissingStops() ||
      this.isReturnTooEarly() ||
      this.isRepeatEmpty()
    ) {
      this.tripForm.markAllAsTouched();
      return;
    }
    await this.save(async () => {
      if (!this.hasDeclared()) {
        await this.driver.acceptDeclaration();
        this.hasDeclared.set(true);
      }
      const request = {
        ...toPublishTripRequest(place, parking, offer),
        ...(this.hasReturnTrip() && {
          returnTrip: toReturnTripRequest(offer.date, offer.returnTime, offer.returnSeats),
        }),
        ...(this.repeatDates().length > 0 && { repeatDates: this.repeatDates() }),
      };
      const trip = await withDeclarations(
        { driver: this.driver, modalController: this.modalController },
        request.vehicleId,
        () => this.driver.publishTrip(request),
      );
      this.published.set(trip);
      // El confeti y la oferta de avisos no paran nada: si fallan, el error
      // llega al registro global (provideBrowserGlobalErrorListeners)
      void this.celebration.celebrate();
      const count = 1 + (trip.repeatedTrips?.length ?? 0);
      void this.toast.showSuccess(
        count > 1
          ? translate('publish.repeat.published', { count })
          : translate('screens.publishTrip.viajePublicado'),
      );
      void this.permissionPrompts.offerPush('publish');
    });
  }

  // Otro viaje: mismo vehículo y trayecto, nueva hora, desde el primer paso
  async handlePublishAnother(): Promise<void> {
    this.published.set(null);
    this.tripForm.patchValue(getDefaultArrival());
    // El punto de partida del nuevo: sin cambios que perder hasta tocar algo
    this.markAsStartingValue();
    await this.goToStep(1);
  }

  private markAsStartingValue(): void {
    this.startingValue.set(JSON.stringify(this.tripForm.getRawValue()));
  }

  // Guarda con el botón cargando; los errores, en un aviso, sin perder lo escrito
  private async save(action: () => Promise<void>): Promise<void> {
    this.isSaving.set(true);
    try {
      await action();
    } catch (error) {
      void this.toast.showError(publishErrorMessage(ApiError.fromHttpError(error)));
    } finally {
      this.isSaving.set(false);
    }
  }
}
