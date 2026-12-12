import { inject, Injectable, signal } from '@angular/core';
import { dateTimeFormat } from '../../core/i18n/app-locale';
import { rethrowUnlessApiError } from '../../core/models/api-error.model';
import { TripEntryResponse } from '../../core/models/my-trips.model';
import { TripsService } from '../../core/services/trips/trips.service';
import { toIsoDate } from '../../shared/utils/date.util';
import { formatDateLabel } from '../../shared/components/ui/datetime-field/datetime-field';
import { formatTime } from '../matching/trip-results';
import { NextTrip, nextTripLink, pickNextTrip } from '../trips/next-trip-card/next-trip';

// El próximo viaje que ya es seguro: cuándo sale y su pantalla
export interface NextDeparture {
  departureAt: string;
  link: string;
}

const DAY_MS = 86_400_000;

// El próximo viaje para el coche de la navegación: el que conduce o en el que
// tiene plaza aceptada (una solicitud pendiente aún no es un viaje). El que
// está en curso no cuenta: de ese se encarga ChatService.liveTrip
@Injectable({ providedIn: 'root' })
export class NextDepartureService {
  private readonly trips = inject(TripsService);
  private readonly nextState = signal<NextDeparture | null>(null);

  readonly next = this.nextState.asReadonly();

  // Si falla, se queda como estaba: se vuelve a intentar al navegar
  async refresh(): Promise<void> {
    try {
      const { items } = await this.trips.listMyTripEntries('upcoming', 0);
      const candidates = await Promise.all(items.map((entry) => this.toCandidate(entry)));
      const next = pickNextTrip(
        candidates
          .filter((candidate) => candidate !== null)
          .filter(({ trip }) => trip.status !== 'in_progress'),
      );
      this.nextState.set(
        next ? { departureAt: next.trip.departureAt, link: nextTripLink(next) } : null,
      );
    } catch (error) {
      rethrowUnlessApiError(error);
    }
  }

  private async toCandidate(entry: TripEntryResponse): Promise<NextTrip | null> {
    if (entry.role === 'driver') {
      return entry;
    }
    return entry.request.status === 'accepted'
      ? { ...entry, trip: await this.trips.getTrip(entry.request.trip.id) }
      : null;
  }
}

// Debajo del coche caben unas 11 letras: «Hoy 07:40», «Lun 07:40» en los
// próximos días y solo la fecha, «24 dic», desde una semana
export function shortDeparture(departureAt: string, now = new Date()): string {
  const departure = new Date(departureAt);
  const isoDate = toIsoDate(departure);
  if (isoDate === toIsoDate(now)) {
    return `${formatDateLabel(isoDate, now)} ${formatTime(departureAt)}`;
  }
  if (departure.getTime() - now.getTime() < 6 * DAY_MS) {
    const weekday = dateTimeFormat({ weekday: 'short' }).format(departure);
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${formatTime(departureAt)}`;
  }
  return dateTimeFormat({ day: 'numeric', month: 'short' }).format(departure);
}
