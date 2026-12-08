import { Component, computed, DestroyRef, effect, inject, resource, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonContent,
  IonIcon,
  IonInputOtp,
  IonSpinner,
  ModalController,
} from '@ionic/angular';
import {
  businessOutline,
  callOutline,
  checkmarkCircle,
  chatbubblesOutline,
  checkmarkCircleOutline,
  chevronBackOutline,
  chevronForwardOutline,
  documentTextOutline,
  homeOutline,
  locationOutline,
  personRemoveOutline,
  walkOutline,
  timeOutline,
} from 'ionicons/icons';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { map } from 'rxjs';
import { Translate } from '../../../core/i18n/translate';
import { ApiError } from '../../../core/models/api-error.model';
import { ChatContact } from '../../../core/models/chat.model';
import { SeatRequest } from '../../../core/models/seat-request.model';
import { DriverTrackingService } from '../../../core/services/drivers/driver-tracking.service';
import { DriverService } from '../../../core/services/drivers/driver.service';
import { LocationService } from '../../../core/services/location/location.service';
import { TripCallService } from '../../../core/services/trips/trip-call.service';
import { ConfirmService } from '../../../core/services/ui/confirm.service';
import { LanguageService } from '../../../core/services/ui/language.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import {
  injectLiveSheet,
  injectMatchesMedia,
  WIDE_ASIDE_MEDIA_QUERY,
} from '../../../shared/utils/desktop-query.util';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { formatSeats } from '../../../shared/utils/seats.util';
import { scrollBehavior } from '../../../shared/utils/motion.util';
import { isCampusName } from '../../matching/campus';
import { getFirstName } from '../../matching/trip-driver/trip-driver';
import { ReviewTarget, TripReviewCard } from '../trip-review/trip-review-card';
import { checkFinish, completeFinish, FinishCheck, formatDistance } from '../finish-trip.util';
import { askFinishTrip, openIncidentDialog } from '../live-trip-dialogs';
import { LiveTripMap, LiveTripStatus } from '../passenger-requests/live-trip-map/live-trip-map';
import {
  headingTo,
  isArriving,
  journeyStages,
  liveEtaText,
  LiveTripHero,
  LiveTripSheet,
  stageIndex,
} from '../live-trip-hero.util';
import { LiveTripOtherActions, LiveTripQuickActions } from '../live-trip-safety/live-trip-safety';
import { DragScroll } from '../../../shared/directives/drag-scroll.directive';
import { TripShareService } from '../../../core/services/trips/trip-share.service';
import { buildLiveShareText } from '../trip-share-text';
import { PassengerIncidentModal } from '../passenger-requests/passenger-incident-modal/passenger-incident-modal';
import { LoadingState } from '../../../shared/components/ui/loading-state/loading-state';
import { ParticipantEmail } from '../../../shared/components/ui/participant-email/participant-email';
import { EmptyState } from '../../../shared/components/ui/empty-state/empty-state';
import { lastGoodValue } from '../live-trip-connection.util';
import { LiveTripConnection } from '../live-trip-connection/live-trip-connection';

// Una recogida sigue siendo «la siguiente» hasta 5 min después de su hora
// (lo que se espera al pasajero antes de poder marcar «No se presentó»)
const PICKUP_GRACE_MS = 5 * 60 * 1000;
const CLOCK_UPDATE_MS = 60_000;
// Cada cuánto se vuelven a pedir las plazas (como en la pantalla del pasajero)
const REFRESH_MS = 15_000;
const DRIVER_STAGES = ['live.stages.pickups', 'live.stages.toDestination', 'live.stages.arrival'];
// La URL de esta pantalla: la hoja del móvil solo está abierta en ella
const DRIVE_URL = /^\/tabs\/trips\/drive\//;

// Pantalla del viaje en curso del conductor (/tabs/trips/drive/:id). En
// escritorio, el mapa (8) y los detalles (4); en el móvil, el mapa a toda la
// pantalla y los detalles en una hoja inferior que se arrastra. Detalles: lo
// siguiente que hay que hacer, el progreso, sus pasajeros
// con la hora y el punto de recogida y «Terminar viaje». Mientras está abierta
// se sigue compartiendo la posición (DriverTrackingService); al terminar,
// vuelve a Tus viajes
@Component({
  selector: 'app-driver-live-trip',
  imports: [
    LiveTripConnection,
    ParticipantEmail,
    EmptyState,
    LoadingState,
    NgTemplateOutlet,
    IonButton,
    IonCard,
    IonCardContent,
    IonContent,
    IonIcon,
    IonInputOtp,
    IonSpinner,
    LiveTripHero,
    LiveTripMap,
    DragScroll,
    LiveTripOtherActions,
    LiveTripQuickActions,
    PassengerIncidentModal,
    LiveTripSheet,
    TripReviewCard,
    RouterLink,
    TranslocoPipe,
  ],
  templateUrl: './driver-live-trip.page.html',
  styleUrls: [
    '../../tabs/tab-page.scss',
    './driver-live-trip.page.scss',
    './driver-live-trip.desktop.scss',
  ],
})
export class DriverLiveTripPage {
  protected readonly waitingIcon = timeOutline;
  private readonly driver = inject(DriverService);
  private readonly tracking = inject(DriverTrackingService);
  private readonly confirm = inject(ConfirmService);
  private readonly modalController = inject(ModalController);
  private readonly toast = inject(ToastService);
  private readonly tripShare = inject(TripShareService);
  private readonly tripCall = inject(TripCallService);
  private readonly location = inject(LocationService);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly translate: Translate = (key, params) => this.transloco.translate(key, params);

  private readonly tripId = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id') ?? '')),
    { initialValue: '' },
  );

  // El viaje, por su id (el conductor solo ve los suyos)
  readonly tripResource = resource({
    params: () => this.tripId() || undefined,
    loader: ({ params: id }) => this.driver.getMyTrip(id),
  });
  // El último dato bueno: un refresco que falla no borra la pantalla
  readonly trip = lastGoodValue(this.tripResource);
  readonly isInProgress = computed(() => this.trip()?.status === 'in_progress');
  // Para alguien de confianza: solo el trayecto (sin datos de los pasajeros)
  readonly safetyShareText = computed(() => {
    const trip = this.trip();
    this.language.currentLanguage();
    return trip ? buildLiveShareText(trip, this.translate) : '';
  });

  // Los pasajeros aceptados (también los que ya se bajaron), por hora de recogida
  readonly requests = resource({
    params: () => (this.isInProgress() ? this.trip()?.id : undefined),
    loader: ({ params: id }) => this.driver.listTripRequests(id),
  });
  readonly passengers = computed(() =>
    (this.requests.hasValue() ? this.requests.value() : [])
      .filter(({ status }) => status === 'accepted' || status === 'completed')
      .sort((first, second) => pickupTime(first) - pickupTime(second)),
  );
  private readonly now = signal(Date.now());
  readonly nextPickup = computed(
    () =>
      this.passengers().find(
        (request) =>
          request.pickupLocation &&
          !request.boardedAt &&
          pickupTime(request) + PICKUP_GRACE_MS >= this.now(),
      ) ?? null,
  );

  readonly allOnBoard = computed(() =>
    this.passengers().every((request) => Boolean(request.boardedAt)),
  );
  // A quién toca validar: el primero, por orden de recogida, que no ha subido
  readonly activePickupId = computed(
    () => this.passengers().find((request) => !request.boardedAt)?.id ?? null,
  );
  // La tarjeta que toca: el siguiente por recoger o, con todos dentro, el
  // primero que sigue en el coche (los que ya se bajaron, no)
  readonly focusPassengerId = computed(
    () =>
      this.activePickupId() ??
      this.passengers().find((request) => request.status === 'accepted')?.id ??
      null,
  );
  // Recogidas hechas (o sin pasajeros): la etapa pasa a «Al destino»
  readonly arePickupsDone = computed(() => this.activePickupId() === null);
  // La tarjeta del carrusel que se ve (para los puntos)
  readonly carouselIndex = signal(0);
  // Adónde va: al campus, un edificio; de vuelta, una casa
  readonly destinationIcon = computed(() =>
    isCampusName(this.trip()?.destinationName) ? businessOutline : homeOutline,
  );
  // Los que subieron (también los que ya se bajaron): los coches de menos
  readonly boardedCount = computed(
    () => this.passengers().filter((request) => Boolean(request.boardedAt)).length,
  );
  // En el coche ahora y los que ya se bajaron (cierre por pasajero)
  readonly onBoardCount = computed(
    () =>
      this.passengers().filter((request) => request.status === 'accepted' && request.boardedAt)
        .length,
  );
  readonly droppedOffCount = computed(
    () => this.passengers().filter((request) => request.status === 'completed').length,
  );
  // Nadie por recoger ni en el coche (sin pasajeros, o todos bajados o sin
  // presentarse): lo único que queda es terminar, así que el botón sube arriba
  // Había pasajeros y se han bajado todos (sin pasajeros, no: hay que terminar)
  private readonly hasEveryoneGotOff = computed(
    () =>
      this.passengers().length > 0 &&
      this.passengers().every((request) => request.status === 'completed'),
  );
  readonly isReadyToFinish = computed(
    () =>
      this.requests.hasValue() &&
      this.passengers().every((request) => request.status === 'completed'),
  );
  private readonly droppingOffIds = signal<ReadonlySet<string>>(new Set());

  readonly isSharing = computed(() => this.tracking.tripId() === this.trip()?.id);
  readonly gapMinutes = this.tracking.gapMinutes;
  readonly isLocationBlocked = this.tracking.isLocationBlocked;
  readonly isFinishing = signal(false);
  // La respuesta a «Terminar viaje» (distancia al destino), mientras se confirma
  readonly finishCheck = signal<FinishCheck | null>(null);
  // Recién terminado aquí: la hoja enseña el aviso y la valoración de los
  // pasajeros en lugar de salir enseguida
  readonly justFinished = signal(false);
  // Ya valoró (o dejó para luego) a todos: entonces sale «Volver a Tus viajes»
  readonly areReviewsDone = signal(false);
  // Mientras valora de uno en uno: en cuál va, para «1 de 2» en la cabecera
  readonly reviewStep = signal<{ number: number; total: number } | null>(null);
  // «Ha bajado» por confirmar, en la hoja en vez de en una ventana
  readonly pendingDropOff = signal<SeatRequest | null>(null);
  readonly reviewTargets = computed<ReviewTarget[]>(() =>
    this.passengers().map((request) => ({
      id: request.passenger.id,
      name: getFirstName(request.passenger.name),
    })),
  );
  protected readonly formatDistance = formatDistance;
  readonly isPageVisible = signal(true);
  // Lo que el mapa sabe en directo (minutos hasta la recogida y el destino)
  readonly liveStatus = signal<LiveTripStatus | null>(null);
  readonly etaText = computed(() => {
    this.language.currentLanguage();
    return liveEtaText(this.liveStatus(), Boolean(this.nextPickup()), {
      keys: { pickup: 'live.hero.atPickupIn', stale: 'live.hero.noOwnLocation' },
      translate: this.translate,
    });
  });
  readonly isToCampus = computed(() => isCampusName(this.trip()?.destinationName));
  // Recogidas hechas y a menos de 300 m del campus: «Llegada» es la etapa actual
  readonly isNearDestination = computed(
    () =>
      this.arePickupsDone() &&
      this.isToCampus() &&
      isArriving(this.liveStatus()?.destinationMeters ?? null),
  );
  readonly heroTitle = computed(() => {
    const next = this.nextPickup();
    this.language.currentLanguage();
    return next
      ? this.translate('live.hero.pickUp', { name: getFirstName(next.passenger.name) })
      : this.translate(headingTo(this.isToCampus(), this.isNearDestination()));
  });
  readonly stages = computed(() => {
    this.language.currentLanguage();
    return journeyStages(
      DRIVER_STAGES.map((key) => this.translate(key)),
      stageIndex(!this.arePickupsDone(), this.isNearDestination()),
    );
  });
  readonly sheet = injectLiveSheet(DRIVE_URL);
  // Las acciones (terminar, compartir, reportar, SOS) en filas con su texto
  // solo si la columna de 4 tiene sitio; si no (móvil y tabletas), en la fila
  // de botones cortos
  private readonly isWideAside = injectMatchesMedia(WIDE_ASIDE_MEDIA_QUERY);
  readonly hasActionRows = computed(() => this.sheet.isDesktop() && this.isWideAside());
  // Los teléfonos para llamar: resource y no effect, para no pintar los de
  // otro viaje si la respuesta llega tarde
  private readonly contactsData = resource({
    params: () => this.trip()?.id,
    loader: ({ params: tripId }) => this.tripCall.loadContacts(tripId),
  });
  readonly contacts = computed<ChatContact[]>(() =>
    this.contactsData.hasValue() ? this.contactsData.value() : [],
  );
  readonly contactsMap = computed(() => new Map(this.contacts().map((c) => [c.id, c])));
  protected readonly locationIcon = locationOutline;
  protected readonly confirmFinishIcon = checkmarkCircleOutline;
  protected readonly firstName = (name: string) => getFirstName(name);
  protected readonly callIcon = callOutline;
  protected readonly previousIcon = chevronBackOutline;
  protected readonly nextIcon = chevronForwardOutline;
  protected readonly reportIcon = documentTextOutline;
  protected readonly finishedIcon = checkmarkCircle;
  protected readonly noShowIcon = personRemoveOutline;
  protected readonly dropOffIcon = walkOutline;
  protected readonly chatIcon = chatbubblesOutline;
  protected readonly formatSeats = formatSeats;

  // Código de 4 cifras introducido para cada pasajero
  private readonly boardCodeMap = signal<Record<string, string>>({});
  private readonly validatingBoardMap = signal<Record<string, boolean>>({});

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), CLOCK_UPDATE_MS);
    // Las plazas se vuelven a pedir cada poco: así se ve el «He llegado» que
    // marca un pasajero desde su móvil
    const refreshTimer = setInterval(() => {
      if (this.isPageVisible() && this.isInProgress() && !this.justFinished()) {
        this.requests.reload();
      }
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearInterval(refreshTimer);
    });
    // Todos bajados (lo marque el conductor o cada pasajero): el servidor ya
    // ha terminado el viaje; aquí, el aviso y valorar a los pasajeros
    effect(() => {
      if (this.isInProgress() && !this.justFinished() && this.hasEveryoneGotOff()) {
        this.tracking.stop();
        this.justFinished.set(true);
        void this.toast.showSuccess(this.translate('live.toast.allOff'));
      }
    });
    // Si se entra con el viaje en curso, su posición se sigue enviando
    effect(() => {
      const trip = this.trip();
      if (trip?.status === 'in_progress') {
        this.tracking.start(trip.id);
      }
    });
    // Al validar a uno o al bajarse, el carrusel pasa solo al siguiente que toca
    effect(() => {
      const focusId = this.focusPassengerId();
      if (focusId) {
        setTimeout(() => this.scrollToPickup(focusId));
      }
    });
  }

  // La tarjeta que se ve, al deslizar el carrusel
  handleCarouselScroll(event: Event): void {
    const carousel = event.target as HTMLElement;
    if (carousel.clientWidth > 0) {
      this.carouselIndex.set(Math.round(carousel.scrollLeft / carousel.clientWidth));
    }
  }

  // Lleva el carrusel a la tarjeta de un pasajero (por su id: el contenido de
  // la hoja del móvil lo crea Ionic y un viewChild no lo vería)
  scrollToPickup(requestId: string): void {
    const slide = document.getElementById(`pickup-${requestId}`);
    const carousel = slide?.parentElement;
    if (slide && carousel) {
      // Con la posición exacta en pantalla (offsetLeft redondea a píxeles
      // enteros y dejaba 1px de la tarjeta anterior junto al borde)
      const offset = slide.getBoundingClientRect().left - carousel.getBoundingClientRect().left;
      carousel.scrollTo?.({ left: carousel.scrollLeft + offset, behavior: scrollBehavior() });
    }
  }

  canCallPassenger(passengerId: string): boolean {
    const contact = this.contactsMap().get(passengerId);
    return this.tripCall.canCall(this.trip()?.status, contact);
  }

  callPassengerLabel(name: string, passengerId: string): string {
    const contact = this.contactsMap().get(passengerId);
    return this.tripCall.callLabel(contact, name);
  }

  handleCallPassenger(passenger: { id: string; name: string }): void {
    const contact = this.contactsMap().get(passenger.id);
    this.tripCall.call(contact, this.trip()?.status);
  }

  ionViewWillLeave(): void {
    void this.sheet.close();
  }

  ionViewWillEnter(): void {
    this.sheet.enter();
    this.isPageVisible.set(true);
  }

  ionViewDidLeave(): void {
    this.isPageVisible.set(false);
  }

  boardCode(requestId: string): string {
    return this.boardCodeMap()[requestId] ?? '';
  }

  setBoardCode(requestId: string, value: string): void {
    const sanitized = value.replace(/\D/g, '').slice(0, 4);
    this.boardCodeMap.update((current) => ({ ...current, [requestId]: sanitized }));
  }

  isValidatingBoard(requestId: string): boolean {
    return !!this.validatingBoardMap()[requestId];
  }

  private getPickupReferenceMs(request: SeatRequest): number {
    if (request.pickupAt) {
      return Date.parse(request.pickupAt);
    }
    const currentTrip = this.trip();
    if (currentTrip?.departureAt) {
      return Date.parse(currentTrip.departureAt);
    }
    return 0;
  }

  canMarkNoShow(request: SeatRequest): boolean {
    const reference = this.getPickupReferenceMs(request);
    return this.now() >= reference + PICKUP_GRACE_MS;
  }

  noShowWaitMinutes(request: SeatRequest): number {
    const reference = this.getPickupReferenceMs(request);
    const remainingMs = reference + PICKUP_GRACE_MS - this.now();
    return Math.max(1, Math.ceil(remainingMs / 60000));
  }

  // Se lanza sola al escribir la cuarta cifra (ionComplete). Si el código no
  // vale, vacía las casillas y vuelve a la primera para escribirlo otra vez
  async handleBoard(requestId: string, codeInput?: IonInputOtp): Promise<void> {
    const code = this.boardCode(requestId);
    if (code.length !== 4 || this.isValidatingBoard(requestId)) {
      return;
    }
    this.validatingBoardMap.update((current) => ({ ...current, [requestId]: true }));
    try {
      await this.driver.boardPassenger(requestId, code);
      void this.toast.showSuccess(this.translate('live.toast.boarded'));
      this.requests.reload();
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
      this.setBoardCode(requestId, '');
      // En el siguiente ciclo, cuando las casillas ya se han vaciado
      setTimeout(() => void codeInput?.setFocus(0));
    } finally {
      this.validatingBoardMap.update((current) => ({ ...current, [requestId]: false }));
    }
  }

  async handleNoShow(requestId: string): Promise<void> {
    const confirmed = await this.confirm.ask({
      header: this.translate('live.noShow.header'),
      message: this.translate('live.noShow.message'),
      confirmText: this.translate('live.noShow.confirm'),
      cancelText: this.translate('live.noShow.cancel'),
    });
    if (!confirmed) {
      return;
    }
    try {
      await this.driver.markNoShow(requestId);
      void this.toast.showSuccess(this.translate('live.toast.noShow'));
      this.requests.reload();
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
    }
  }

  isDroppingOff(requestId: string): boolean {
    return this.droppingOffIds().has(requestId);
  }

  // «Ha bajado»: cierra la plaza de un pasajero a bordo (no se puede
  // deshacer: se confirma). Si era el último, el viaje termina solo y la hoja
  // enseña el aviso y las valoraciones, como al terminarlo
  // «Ha bajado»: lo pregunta en la hoja (móvil, sin ventana encima) o en una
  // ventana (escritorio, como «Terminar viaje»)
  async handleDropOff(request: SeatRequest): Promise<void> {
    if (!this.sheet.isDesktop()) {
      this.pendingDropOff.set(request);
      return;
    }
    const name = getFirstName(request.passenger.name);
    const isConfirmed = await this.confirm.ask({
      header: this.translate('live.dropOffQuestion', { name }),
      message: this.translate('live.dropOffHelp', { name }),
      confirmText: this.translate('live.bajado'),
      cancelText: this.translate('live.todavia'),
    });
    if (isConfirmed) {
      await this.confirmDropOff(request);
    }
  }

  async confirmDropOff(request: SeatRequest): Promise<void> {
    this.droppingOffIds.update((ids) => new Set([...ids, request.id]));
    try {
      const updated = await this.driver.dropOffPassenger(request.id);
      this.requests.update((list) =>
        list?.map((item) => (item.id === updated.id ? updated : item)),
      );
      // Si era el último, el viaje lo termina el efecto de «todos bajados»
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
    } finally {
      this.droppingOffIds.update((ids) => new Set([...ids].filter((id) => id !== request.id)));
      this.pendingDropOff.set(null);
    }
  }

  // Dónde está cada pasajero: en el coche (y, a la vuelta, dónde se baja) o
  // dónde recogerlo
  protected passengerPlace(request: SeatRequest): string {
    if (!request.boardedAt) {
      return this.pickupPlace(request);
    }
    return request.direction === 'from-campus' && request.dropoffName
      ? this.translate('live.inCarDropoff', { place: request.dropoffName })
      : this.translate('live.inCar');
  }

  // Dónde recoger (sin hora por ahora: la estimada no suma las otras recogidas)
  protected pickupPlace(request: SeatRequest): string {
    if (request.direction === 'from-campus') {
      return this.translate('live.atYourStart');
    }
    return request.pickupName ?? this.translate('live.theirPickup');
  }

  dismissGap(): void {
    this.tracking.dismissGap();
  }

  // «Compartir ubicación»: el navegador pregunta una vez; si no la da, se dice
  // cómo activarla
  async handleShareLocation(): Promise<void> {
    if (!(await this.tracking.shareLocation())) {
      void this.toast.showError(this.translate('live.locationOff.denied'));
    }
  }

  // «Terminar viaje»: mira a qué distancia está del destino y pregunta en la
  // última tarjeta (móvil) o en una ventana (escritorio, live-trip-dialogs)
  async handleFinish(): Promise<void> {
    const trip = this.trip();
    if (!trip || this.isFinishing()) {
      return;
    }
    this.isFinishing.set(true);
    const check = await checkFinish(this.location, trip);
    this.finishCheck.set(check);
    this.isFinishing.set(false);
    if (this.sheet.isDesktop()) {
      const isConfirmed = await askFinishTrip(this.confirm, check, this.translate);
      if (isConfirmed) {
        await this.confirmFinish();
      } else {
        this.cancelFinish();
      }
    }
  }

  async confirmFinish(): Promise<void> {
    const trip = this.trip();
    const check = this.finishCheck();
    if (!trip || !check || this.isFinishing()) {
      return;
    }
    this.isFinishing.set(true);
    const deps = {
      driver: this.driver,
      tracking: this.tracking,
      toast: this.toast,
      translate: this.translate,
    };
    if (await completeFinish(deps, trip.id, check.point)) {
      this.finishCheck.set(null);
      this.justFinished.set(true);
    }
    this.isFinishing.set(false);
  }

  // Terminar, en un aviso arriba cuando ya no queda nadie en el coche o se
  // está llegando al destino; antes, en la fila de acciones (móvil) o a la vista
  readonly showFinishAlert = computed(() => this.isReadyToFinish() || this.isNearDestination());
  // Móvil: qué hace el botón desplegado de la fila de acciones

  // Compartir el viaje con alguien de confianza (el menú del sistema)
  async handleShareTrip(): Promise<void> {
    await this.tripShare.share({
      title: this.translate('share.liveTitle'),
      text: this.safetyShareText(),
    });
  }

  // Reportar una incidencia: el formulario sustituye al resto de la hoja; al
  // enviarla se cancela el viaje (RF-23) y vuelve a Tus viajes
  readonly isReportingIncident = signal(false);
  // En el móvil, el formulario en la hoja; en escritorio, en una ventana
  async handleReport(): Promise<void> {
    const trip = this.trip();
    if (!trip) {
      return;
    }
    if (!this.sheet.isDesktop()) {
      this.isReportingIncident.set(true);
      return;
    }
    const props = { tripId: trip.id, isDriver: true };
    if (await openIncidentDialog(this.modalController, props)) {
      await this.handleIncidentReported();
    }
  }
  async handleIncidentReported(): Promise<void> {
    await this.toast.showSuccess(this.translate('live.toast.incidentDriver'));
    await this.leaveFinished();
  }

  async leaveFinished(): Promise<void> {
    await this.sheet.close();
    await this.router.navigateByUrl('/tabs/trips');
  }

  cancelFinish(): void {
    this.finishCheck.set(null);
  }
}

// Sin hora de recogida, al final
function pickupTime(request: SeatRequest): number {
  return request.pickupAt ? Date.parse(request.pickupAt) : Number.POSITIVE_INFINITY;
}
