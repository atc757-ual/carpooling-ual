import { translate, TranslocoPipe } from '@jsverse/transloco';
import { Component, computed, inject, input } from '@angular/core';
import { TravelPreferencesStore } from '../../../core/services/catalogs/travel-preferences.store';
import { MATCH_FIT_LABELS, MatchFit } from '../match-fit';
import { RouterLink } from '@angular/router';
import { IonIcon, IonItem, IonRouterLink } from '@ionic/angular';
import { timeOutline } from 'ionicons/icons';
import { TripResult } from '../../../core/models/trip-result.model';
import { getFirstName } from '../trip-driver/trip-driver';
import { formatWalkingDistance } from '../../../shared/utils/distance.util';
import { formatSeats } from '../../../shared/utils/seats.util';
import { localizedComputed } from '../../../core/i18n/localized-computed';

// Un viaje de los resultados (SearchTripCard de la guía): horas de salida y
// llegada con las plazas libres («Última plaza» en píldora ámbar si solo queda
// una), el trayecto, quien conduce y el desvío con la hora de salida. Toda la
// tarjeta es un ion-item que lleva al detalle del viaje
import { RouteText } from '../../../shared/components/ui/route-text/route-text';

@Component({
  selector: 'app-trip-result-card',
  imports: [RouterLink, IonRouterLink, IonItem, IonIcon, TranslocoPipe, RouteText],
  templateUrl: './trip-result-card.html',
  styleUrl: './trip-result-card.scss',
})
export class TripResultCard {
  private readonly travelPreferences = inject(TravelPreferencesStore);

  readonly trip = input.required<TripResult>();

  // Las preferencias del conductor: en móvil las 3 primeras y +N; en escritorio todas
  readonly preferences = computed(() =>
    this.travelPreferences.format(this.trip().driver.preferences),
  );

  // El pasajero ya tiene una solicitud viva en este viaje
  readonly isRequested = input(false);
  // El más compatible según el matching
  readonly isBestMatch = input(false);
  // Las preferencias del conductor encajan con las del perfil del pasajero
  readonly isPreferenceMatch = input(false);
  // Cómo encaja con la búsqueda: el color del borde de abajo
  readonly fit = input<MatchFit>('fair');

  // «Llega 1 h antes de tu horario»: solo si no había viajes en el rango
  readonly outsideRangeLabel = localizedComputed(() => outsideRangeText(this.trip()));
  protected readonly fitLabel = computed(() => MATCH_FIT_LABELS[this.fit()]);

  readonly isLastSeat = computed(() => this.trip().freeSeats === 1);
  // «3 plazas»; con una libre, «Única plaza» si solo ofrecía esa y «Última
  // plaza» si ya se han ocupado las demás. Lo mismo en la píldora y en la
  // etiqueta del enlace
  readonly seatsLabel = localizedComputed(() => {
    const { freeSeats, offeredSeats } = this.trip();
    if (freeSeats !== 1) {
      return formatSeats(freeSeats);
    }
    return translate(offeredSeats === 1 ? 'searchResults.onlySeat' : 'searchResults.lastSeat');
  });

  // Sin repetir la calle de la ruta: dónde y cuándo le recoge. En paradas, la
  // suya (andando); si no, el desvío y la hora de recogida (o de salida)
  readonly pickupMetaLabel = localizedComputed(() => {
    const { pickupDetourMinutes, departureTime, pickupTime, pickupStop } = this.trip();
    if (pickupStop) {
      const walk = formatWalkingDistance(pickupStop.walkingDistanceM);
      return pickupTime
        ? translate('screens.tripResultCard.stopAt', {
            stop: pickupStop.name,
            walk,
            time: pickupTime,
          })
        : translate('screens.tripResultCard.stop', { stop: pickupStop.name, walk });
    }
    const detour =
      pickupDetourMinutes <= 0
        ? translate('screens.tripResultCard.ruta')
        : translate('screens.tripResultCard.desvioMin', { pickupDetourMinutes });
    return pickupTime
      ? translate('screens.tripResultCard.pickupAt', { detour, time: pickupTime })
      : translate('screens.tripResultCard.departsAt', { detour, time: departureTime });
  });

  // Lo que lee el lector de pantalla del enlace (cubre toda la tarjeta y su
  // nombre sustituye a lo que lleva dentro): todo lo que se ve, en frases y
  // sin «→» (se leía «flecha derecha»; WCAG 1.3.1). Las preferencias, en el detalle
  readonly linkLabel = localizedComputed(() => {
    const { driver, departureTime, arrivalTime, origin, destination, expectedDelayMin } =
      this.trip();
    const route = translate('screens.tripResultCard.verViaje', {
      name: getFirstName(driver.name),
      departureTime,
      arrivalTime,
      origin,
      destination,
    });
    const parts = [
      route,
      // Sin viajes en el rango: cuánto se sale de él, como se ve en la tarjeta
      this.outsideRangeLabel(),
      this.fitLabel(),
      this.isBestMatch() ? translate('searchResults.bestMatch') : null,
      this.isRequested() ? translate('searchResults.requested') : this.seatsLabel(),
      this.pickupMetaLabel(),
      expectedDelayMin
        ? translate('searchResults.expectedDelay', { minutes: expectedDelayMin })
        : null,
    ];
    return `${parts.filter((part) => part !== null).join('. ')}.`;
  });

  protected readonly timeIcon = timeOutline;
}

// «1 h 5 min» o «20 min»
function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

// Cuánto se sale el viaje del rango buscado, o null si está dentro
export function outsideRangeText(
  trip: Pick<TripResult, 'minutesOutsideRange' | 'direction'>,
): string | null {
  const outside = trip.minutesOutsideRange;
  if (outside === undefined || outside === 0) {
    return null;
  }
  const side = outside < 0 ? 'before' : 'after';
  const kind = trip.direction === 'to-campus' ? 'arrival' : 'departure';
  return translate(`searchResults.outside.${kind}.${side}`, {
    time: formatMinutes(Math.abs(outside)),
  });
}
