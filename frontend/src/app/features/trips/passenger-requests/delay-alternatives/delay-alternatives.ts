import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonIcon, IonSpinner } from '@ionic/angular';
import { translate, TranslocoPipe } from '@jsverse/transloco';
import { chevronDownOutline, chevronUpOutline } from 'ionicons/icons';
import { ApiError } from '../../../../core/models/api-error.model';
import { Trip } from '../../../../core/models/driver.model';
import { RelocationOptions } from '../../../../core/models/relocation.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { TripMatch } from '../../../../core/models/trip-match.model';
import { TripSearch } from '../../../../core/models/trip-search.model';
import { PlacesService } from '../../../../core/services/places/places.service';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { TripsService } from '../../../../core/services/trips/trips.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { getFirstName } from '../../../matching/trip-driver/trip-driver';
import { toRequestPickup } from '../../../matching/trip-pickup';
import { formatTime } from '../../../matching/trip-results';
import { TripSearchStateService } from '../../../matching/trip-search-state.service';
import { DELAY_REFRESH_MS } from '../delay-refresh';
import { nearestParking, toSearchFromRequest } from '../relocation-card/relocation-card';

// En la hoja, como mucho estos; el resto, en Resultados
export const SHOWN_ALTERNATIVES = 3;

// Todas las alternativas por prioridad: la que encaja al 100 %, las de su
// horario (±20 min) y las demás del día (como la reubicación)
export function alternativesOf(options: RelocationOptions): TripMatch[] {
  return [
    ...(options.exactMatch ? [options.exactMatch] : []),
    ...options.matches,
    ...options.sameDayMatches,
  ];
}

// La plaza que le aceptaron en sustitución de esta, si la hay
export function acceptedReplacementOf(
  requests: SeatRequest[],
  replacedId: string,
): SeatRequest | null {
  return (
    requests.find(
      ({ replacesRequestId, status }) => replacesRequestId === replacedId && status === 'accepted',
    ) ?? null
  );
}

// Su petición en sustitución de esta plaza, pendiente o ya aceptada
function findReplacement(requests: SeatRequest[], replacedId: string): SeatRequest | null {
  return (
    requests.find(
      ({ replacesRequestId, status }) =>
        replacesRequestId === replacedId && (status === 'pending' || status === 'accepted'),
    ) ?? null
  );
}

// Buscar otro viaje sin soltar la plaza del que llega tarde (16/12/2026): en
// la hoja del viaje en curso, bajo el aviso de retraso, una sección plegable
// con las alternativas y «Pedir plaza». Conserva su plaza hasta que le
// aceptan la nueva; entonces la app la suelta sola y le lleva a la nueva
@Component({
  selector: 'app-delay-alternatives',
  imports: [IonButton, IonIcon, IonSpinner, TranslocoPipe],
  templateUrl: './delay-alternatives.html',
  styleUrl: './delay-alternatives.scss',
})
export class DelayAlternatives {
  private readonly requests = inject(SeatRequestsService);
  private readonly trips = inject(TripsService);
  private readonly places = inject(PlacesService);
  private readonly searchState = inject(TripSearchStateService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  // Su plaza aceptada en el viaje con retraso, y ese viaje
  readonly request = input.required<SeatRequest>();
  readonly trip = input.required<Trip>();
  // Le han aceptado la nueva: su plaza vieja ya está libre
  readonly replaced = output<SeatRequest>();

  readonly isOpen = signal(false);
  readonly requestingId = signal<string | null>(null);
  protected readonly openIcon = chevronDownOutline;
  protected readonly closeIcon = chevronUpOutline;
  protected readonly formatTime = formatTime;
  protected readonly firstName = getFirstName;

  readonly options = resource({
    params: () => this.request().id,
    loader: ({ params }) => this.requests.relocationOptions(params),
  });
  readonly alternatives = computed(() =>
    this.options.hasValue() ? alternativesOf(this.options.value()) : [],
  );
  readonly shown = computed(() => this.alternatives().slice(0, SHOWN_ALTERNATIVES));
  readonly hasMore = computed(() => this.alternatives().length > SHOWN_ALTERNATIVES);

  readonly replacement = resource({
    params: () => this.request().id,
    loader: async ({ params }) => findReplacement(await this.requests.listMine(), params),
  });
  private readonly pendingTripId = computed(() => {
    const found = this.replacement.hasValue() ? this.replacement.value() : null;
    return found?.status === 'pending' ? found.trip.id : undefined;
  });
  readonly pendingTrip = resource({
    params: () => this.pendingTripId(),
    loader: ({ params }) => this.trips.getTrip(params),
  });
  readonly isWaiting = computed(() => this.pendingTripId() !== undefined);
  // Tras «Pedir plaza» el botón desaparece: el foco pasa al texto de espera
  // para no perderse al principio de la página (WCAG 2.4.3)
  private readonly waitingText = viewChild<ElementRef<HTMLElement>>('waitingText');
  private shouldFocusWaiting = false;
  readonly currentDriver = computed(() => getFirstName(this.trip().driver.name));

  constructor() {
    effect(() => {
      const text = this.waitingText();
      if (text && this.shouldFocusWaiting) {
        this.shouldFocusWaiting = false;
        text.nativeElement.focus();
      }
    });
    // Mientras espera, se vuelve a preguntar: el otro conductor puede aceptar
    // con la pantalla abierta
    effect((onCleanup) => {
      const timer = setInterval(() => this.replacement.reload(), DELAY_REFRESH_MS);
      onCleanup(() => clearInterval(timer));
    });
    effect(() => {
      const found = this.replacement.hasValue() ? this.replacement.value() : null;
      if (found?.status === 'accepted') {
        this.replaced.emit(found);
      }
    });
  }

  handleToggle(): void {
    this.isOpen.update((isOpen) => !isOpen);
  }

  async handleRequest(match: TripMatch): Promise<void> {
    if (this.requestingId() !== null) {
      return;
    }
    this.requestingId.set(match.id);
    try {
      const search = await this.searchFromRequest();
      const created = await this.requests.request(match.id, this.request().seats, {
        pickup: toRequestPickup(search, { pickupStop: match.stop ?? undefined }),
        replacesRequestId: this.request().id,
      });
      if (created.status === 'accepted') {
        this.replaced.emit(created);
        return;
      }
      this.isOpen.set(false);
      this.shouldFocusWaiting = true;
      this.replacement.reload();
      void this.toast.showSuccess(
        translate('request.driverDelay.requested', { driver: getFirstName(match.driver.name) }),
      );
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
    } finally {
      this.requestingId.set(null);
    }
  }

  // Resultados con todas sus alternativas; la plaza se pide desde el detalle,
  // también sin soltar la suya
  async handleSeeAll(): Promise<void> {
    try {
      const search = await this.searchFromRequest();
      const { id } = this.request();
      this.searchState.set({ ...search, relocationRequestId: id, replacesRequestId: id });
      await this.router.navigateByUrl('/tabs/search/results');
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
    }
  }

  // La búsqueda equivalente a su plaza, con el parking real del viaje
  private async searchFromRequest(): Promise<TripSearch> {
    await this.places.loadParkings();
    const trip = this.trip();
    const request = this.request();
    const isToCampus = (request.direction ?? 'to-campus') === 'to-campus';
    const campus = isToCampus ? trip.destination : trip.origin;
    return toSearchFromRequest(
      request,
      trip,
      nearestParking(this.places.parkings(), campus.coordinates),
    );
  }
}
