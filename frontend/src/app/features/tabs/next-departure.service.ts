import { computed, inject, Injectable, resource } from '@angular/core';
import { dateTimeFormat } from '../../core/i18n/app-locale';
import { rethrowUnlessApiError } from '../../core/models/api-error.model';
import { TripEntryResponse } from '../../core/models/my-trips.model';
import { AuthService } from '../../core/services/auth/auth.service';
import { MyTripsChangesService } from '../../core/services/trips/my-trips-changes.service';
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
// está en curso no cuenta: de ese se encarga ChatService.liveTrip.
// Se pide solo con la sesión abierta, y otra vez cada vez que el usuario
// cambia sus viajes (MyTripsChangesService); lo que cambian otros (que el
// conductor acepte la plaza) se recoge con refresh(), al navegar. Si llegan
// dos respuestas, resource() se queda con la última
@Injectable({ providedIn: 'root' })
export class NextDepartureService {
  private readonly trips = inject(TripsService);
  private readonly auth = inject(AuthService);
  private readonly myTripsChanges = inject(MyTripsChangesService);

  // El último que llegó bien, y de quién: mientras se pide otra vez o si la
  // API falla, el coche no parpadea ni se pierde (pero no pasa a otra cuenta)
  private last: { userId: string; next: NextDeparture | null } | null = null;

  private readonly nextResource = resource({
    params: () => {
      const userId = this.auth.currentUser()?.id;
      return userId ? { userId, version: this.myTripsChanges.version() } : undefined;
    },
    loader: ({ params }) => this.load(params.userId),
  });

  readonly next = computed<NextDeparture | null>(() => {
    const userId = this.auth.currentUser()?.id;
    if (!userId) {
      return null;
    }
    if (this.nextResource.hasValue()) {
      return this.nextResource.value();
    }
    return this.last?.userId === userId ? this.last.next : null;
  });

  // Ya se sabe (llegó la respuesta, falló o hay el de antes de esta cuenta):
  // hasta entonces, el coche espera
  readonly isKnown = computed(() => {
    const userId = this.auth.currentUser()?.id;
    return (
      this.nextResource.hasValue() ||
      this.nextResource.error() !== undefined ||
      (userId !== undefined && this.last?.userId === userId)
    );
  });

  refresh(): void {
    this.nextResource.reload();
  }

  // Si la API falla, el que había. Otro error deja el recurso en error
  // (resource() lo guarda, no lo lanza) y el coche, como estaba
  private async load(userId: string): Promise<NextDeparture | null> {
    try {
      const next = await this.fetchNext();
      this.last = { userId, next };
      return next;
    } catch (error) {
      rethrowUnlessApiError(error);
      return this.last?.userId === userId ? this.last.next : null;
    }
  }

  private async fetchNext(): Promise<NextDeparture | null> {
    const { items } = await this.trips.listMyTripEntries('upcoming', 0);
    const candidates = await Promise.all(items.map((entry) => this.toCandidate(entry)));
    const next = pickNextTrip(
      candidates
        .filter((candidate) => candidate !== null)
        .filter(({ trip }) => trip.status !== 'in_progress'),
    );
    return next ? { departureAt: next.trip.departureAt, link: nextTripLink(next) } : null;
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
