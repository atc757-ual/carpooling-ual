import { Component, computed, inject, input, output, resource } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonItem, IonLabel, IonList } from '@ionic/angular';
import { translate, TranslocoPipe } from '@jsverse/transloco';
import { ApiError } from '../../../../core/models/api-error.model';
import { Trip } from '../../../../core/models/driver.model';
import { RelocationOptions } from '../../../../core/models/relocation.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { TripMatch } from '../../../../core/models/trip-match.model';
import { TripSearch } from '../../../../core/models/trip-search.model';
import { PlacesService } from '../../../../core/services/places/places.service';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { getFirstName } from '../../../matching/trip-driver/trip-driver';
import { formatTime, toTripResult } from '../../../matching/trip-results';
import { TripSearchStateService } from '../../../matching/trip-search-state.service';
import { nearestParking, toSearchFromRequest } from '../relocation-card/relocation-card';

// En las opciones, los dos que mejor encajan; el resto, en Resultados
export const SHOWN_ALTERNATIVES = 2;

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

// Buscar otro viaje sin soltar la plaza del que llega tarde (16/12/2026): en
// las opciones del aviso de retraso, las alternativas: cada una abre su
// detalle, donde pide la plaza. Conserva la suya hasta que le aceptan la
// nueva; entonces la app la suelta sola y le lleva a la nueva (la página)
@Component({
  selector: 'app-delay-alternatives',
  imports: [IonButton, IonItem, IonLabel, IonList, TranslocoPipe],
  templateUrl: './delay-alternatives.html',
  styleUrl: './delay-alternatives.scss',
})
export class DelayAlternatives {
  private readonly requests = inject(SeatRequestsService);
  private readonly places = inject(PlacesService);
  private readonly searchState = inject(TripSearchStateService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  // Su plaza aceptada en el viaje con retraso, y ese viaje
  readonly request = input.required<SeatRequest>();
  readonly trip = input.required<Trip>();
  // Va a otra pantalla (el detalle o Resultados): quien la muestra se cierra
  readonly leaving = output<void>();

  protected readonly formatTime = formatTime;
  protected readonly firstName = getFirstName;

  // Hacia el campus, a qué hora le recoge (y dónde, si recoge en paradas); al
  // volver, a qué hora sale
  startLabel(match: TripMatch): string {
    if (!match.pickupAt) {
      return translate('request.driverDelay.row.departs', { time: formatTime(match.departureAt) });
    }
    const time = formatTime(match.pickupAt);
    return match.stop
      ? translate('request.driverDelay.row.pickupStop', { stop: match.stop.name, time })
      : translate('request.driverDelay.row.pickup', { time });
  }

  readonly options = resource({
    params: () => this.request().id,
    loader: ({ params }) => this.requests.relocationOptions(params),
  });
  readonly alternatives = computed(() =>
    this.options.hasValue() ? alternativesOf(this.options.value()) : [],
  );
  readonly shown = computed(() => this.alternatives().slice(0, SHOWN_ALTERNATIVES));
  readonly hasMore = computed(() => this.alternatives().length > SHOWN_ALTERNATIVES);

  // El detalle de una alternativa: desde ahí pide la plaza, sin soltar la suya
  async handleOpen(match: TripMatch): Promise<void> {
    await this.openFromRequest(`/tabs/search/trips/${match.id}`);
  }

  // Resultados con todas sus alternativas; la plaza se pide desde el detalle,
  // también sin soltar la suya
  async handleSeeAll(): Promise<void> {
    await this.openFromRequest('/tabs/search/results');
  }

  // La búsqueda de su plaza, marcada para sustituirla, con las alternativas
  // como resultados (el detalle de un viaje sale de ellos)
  private async openFromRequest(url: string): Promise<void> {
    try {
      const search = await this.searchFromRequest();
      const { id } = this.request();
      this.searchState.set({ ...search, relocationRequestId: id, replacesRequestId: id });
      this.searchState.setResults(this.alternatives().map((match) => toTripResult(match, search)));
      this.leaving.emit();
      await this.router.navigateByUrl(url);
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
