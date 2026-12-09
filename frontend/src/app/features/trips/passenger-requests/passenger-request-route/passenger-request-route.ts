import { translate, TranslocoPipe } from '@jsverse/transloco';
import { Component, computed, inject, input, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { callOutline, carOutline, chatbubblesOutline, mailOutline } from 'ionicons/icons';
import { ChatContact } from '../../../../core/models/chat.model';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest, SeatRequestStatus } from '../../../../core/models/seat-request.model';
import { TripDriver } from '../../../../core/models/trip-result.model';
import { TravelPreferencesStore } from '../../../../core/services/catalogs/travel-preferences.store';
import { VehicleColorsStore } from '../../../../core/services/catalogs/vehicle-colors.store';
import { TripCallService } from '../../../../core/services/trips/trip-call.service';
import { ParticipantEmail } from '../../../../shared/components/ui/participant-email/participant-email';
import { LicensePlate } from '../../../../shared/components/ui/license-plate/license-plate';
import { CoPassengers } from '../co-passengers/co-passengers';
import { TripsService } from '../../../../core/services/trips/trips.service';
import {
  RouteStop,
  RouteTimeline,
} from '../../../../shared/components/ui/route-timeline/route-timeline';
import {
  RoutePoint,
  TripRouteMap,
} from '../../../../shared/components/ui/trip-route-map/trip-route-map';
import { RATING_ICON } from '../../../../shared/utils/rating.util';
import { formatAvailableSeats, formatSeats } from '../../../../shared/utils/seats.util';
import { vehicleDisplayName } from '../../../../shared/utils/vehicle-display.util';
import {
  getFirstName,
  TripDriver as TripDriverComponent,
} from '../../../matching/trip-driver/trip-driver';
import { formatTime } from '../../../matching/trip-results';
import { formatRouteArrival } from '../../route-arrival';
import { numberFormat } from '../../../../core/i18n/app-locale';
import { LoadingState } from '../../../../shared/components/ui/loading-state/loading-state';
import { localizedComputed } from '../../../../core/i18n/localized-computed';

// Con la plaza en curso o ya terminada (bajado)
const SEAT_HOLDER_STATUSES: ReadonlySet<SeatRequestStatus> = new Set(['accepted', 'completed']);

const RATING_FORMAT = () =>
  numberFormat({
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

// «Tu recorrido» y «Conductor y coche» en el detalle de la solicitud del
// pasajero: el mapa con su punto de recogida, las paradas con sus horas,
// los datos clave y el coche con el color traducido y su muestra
@Component({
  selector: 'app-passenger-request-route',
  imports: [
    CoPassengers,
    LicensePlate,
    ParticipantEmail,
    LoadingState,
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonIcon,
    RouteTimeline,
    TripDriverComponent,
    TripRouteMap,
    RouterLink,
    TranslocoPipe,
  ],
  templateUrl: './passenger-request-route.html',
  styleUrl: './passenger-request-route.scss',
})
export class PassengerRequestRoute {
  private readonly tripsService = inject(TripsService);
  private readonly colors = inject(VehicleColorsStore);
  private readonly travelPreferences = inject(TravelPreferencesStore);
  private readonly tripCall = inject(TripCallService);
  private readonly modalController = inject(ModalController);
  // Con la plaza en curso o ya bajado (sus compañeros solo los ve quien tiene plaza)
  readonly holdsSeat = computed(() => SEAT_HOLDER_STATUSES.has(this.request().status));

  readonly request = input.required<SeatRequest>();
  readonly trip = input.required<Trip>();
  // Qué tarjetas pinta: el recorrido, «Conductor y coche» o las dos (en el
  // detalle de la solicitud, el conductor va en la columna de 4)
  readonly part = input<'route' | 'driver' | 'all'>('all');

  readonly routeResource = resource({
    params: () => this.trip().id,
    loader: ({ params: tripId }) => this.tripsService.getRoute(tripId),
  });
  readonly route = computed(() =>
    this.routeResource.hasValue() ? this.routeResource.value() : null,
  );

  // El teléfono del conductor, solo con la plaza aceptada
  private readonly contactsData = resource({
    params: () => (this.request().status === 'accepted' ? this.trip().id : undefined),
    loader: ({ params: tripId }) => this.tripCall.loadContacts(tripId),
  });
  readonly driverContact = computed<ChatContact | null>(() => {
    const list = this.contactsData.hasValue() ? this.contactsData.value() : [];
    return list.find((contact) => contact.role === 'driver') ?? null;
  });

  // El pasajero ve solo su trayecto: dónde sube y dónde baja. Al ir, su
  // recogida → el campus; al volver, el campus → su bajada. Nunca la salida
  // del conductor: la API ya no la manda (si no tiene plaza, solo la zona)
  readonly pickupPoints = computed<RoutePoint[]>(() => []);

  readonly mapEnds = computed<{ origin: RoutePoint; destination: RoutePoint }>(() => {
    const trip = this.trip();
    const request = this.request();
    if (request.direction === 'from-campus') {
      return {
        origin: { coordinates: trip.origin.coordinates, label: this.pickupName() },
        destination: {
          coordinates: request.dropoffLocation?.coordinates ?? trip.destination.coordinates,
          label: this.dropoffName(),
          isApproximate: !request.dropoffLocation && Boolean(trip.isLocationApproximate),
        },
      };
    }
    return {
      origin: {
        coordinates: request.pickupLocation?.coordinates ?? trip.origin.coordinates,
        label: this.pickupName(),
        isApproximate: !request.pickupLocation && Boolean(trip.isLocationApproximate),
      },
      destination: {
        coordinates: trip.destination.coordinates,
        label: trip.destinationName ?? translate('screens.passengerRequestRoute.destinoViaje'),
      },
    };
  });

  readonly pickupName = localizedComputed(() => {
    const request = this.request();
    const trip = this.trip();
    return (
      request.pickupName ??
      (request.direction === 'from-campus' ? trip.originName : null) ??
      translate('screens.passengerRequestRoute.puntoRecogida')
    );
  });

  // Dónde se baja al volver; sin bajada (solicitudes anteriores), lo que la
  // API dé del destino (la zona del conductor)
  readonly dropoffName = localizedComputed(
    () =>
      this.request().dropoffName ??
      this.trip().destinationName ??
      translate('screens.passengerRequestRoute.destinoViaje'),
  );

  readonly stops = localizedComputed<RouteStop[]>(() => {
    const request = this.request();
    const trip = this.trip();
    if (request.direction === 'from-campus') {
      // Al volver, todos suben en el parking a la hora de salida
      return [
        {
          name: this.pickupName(),
          detail: translate('screens.passengerRequestRoute.salidaYRecogida'),
          time: formatTime(trip.departureAt),
        },
        {
          name: this.dropoffName(),
          detail: translate(
            request.dropoffName
              ? 'screens.passengerRequestRoute.tuBajada'
              : 'screens.passengerRequestRoute.destinoViaje',
          ),
        },
      ];
    }
    // Con la hora de su recogida, si ya está calculada: la API la recalcula
    // con todas las recogidas aceptadas y sus paradas
    return [
      {
        name: this.pickupName(),
        detail: translate('screens.passengerRequestRoute.puntoRecogida'),
        ...(request.pickupAt && { time: formatTime(request.pickupAt) }),
      },
      {
        name: trip.destinationName ?? translate('screens.passengerRequestRoute.destinoViaje'),
        detail: translate('screens.passengerRequestRoute.llegadaAproximada'),
        time: formatRouteArrival(trip.departureAt, this.route()),
      },
    ];
  });

  readonly facts = localizedComputed(() => {
    const request = this.request();
    const trip = this.trip();
    return [
      {
        label: translate('screens.passengerRequestRoute.plazasPides'),
        value: formatSeats(request.seats),
      },
      {
        label: translate('screens.passengerRequestRoute.plazasLibres'),
        value: formatAvailableSeats(trip.availableSeats, trip.offeredSeats),
      },
    ];
  });

  // Si tuvo plaza: aceptada, ya bajado o cancelada después de aceptarse (la
  // misma regla que la API para ver el perfil del conductor)
  readonly hadSeat = computed(() => {
    const { status, answeredAt } = this.request();
    return SEAT_HOLDER_STATUSES.has(status) || (status === 'cancelled' && answeredAt !== null);
  });

  readonly driver = computed<TripDriver>(() => {
    const { driver } = this.trip();
    return {
      id: driver.id,
      name: driver.name,
      avatarKey: driver.avatarKey,
      tripCount: driver.tripCount,
      rating: driver.rating ?? undefined,
      isEmailVerified: true,
    };
  });

  readonly preferences = computed(() =>
    this.travelPreferences.format(this.trip().driver.preferences),
  );

  readonly rating = computed(() => {
    const { rating } = this.driver();
    return rating === undefined ? null : RATING_FORMAT().format(rating);
  });

  protected readonly medalIcon = RATING_ICON;

  async openReviews(): Promise<void> {
    const { id, name } = this.driver();
    const { DriverReviewsModal } =
      await import('../../../matching/driver-reviews-modal/driver-reviews-modal');
    const modal = await this.modalController.create({
      component: DriverReviewsModal,
      cssClass: ['info-dialog', 'list-dialog'],
      componentProps: { driverId: id, driverName: name },
    });
    await modal.present();
  }

  readonly hasChat = computed(() => {
    const { status: requestStatus } = this.request();
    const { status: tripStatus } = this.trip();
    return (
      requestStatus === 'accepted' && (tripStatus === 'confirmed' || tripStatus === 'in_progress')
    );
  });

  protected readonly carIcon = carOutline;
  protected readonly callIcon = callOutline;
  protected readonly chatIcon = chatbubblesOutline;
  protected readonly mailIcon = mailOutline;
  protected readonly driverFirstName = computed(() => getFirstName(this.trip().driver.name));
  protected readonly vehicleName = vehicleDisplayName;
  protected readonly vehicleColor = (color: string | null) => this.colors.label(color);

  chatDriverLabel(): string {
    const name = getFirstName(this.trip().driver.name);
    return translate('common.writeTo', { name });
  }

  canCallDriver(): boolean {
    return this.tripCall.canCall(this.trip().status, this.driverContact());
  }

  callDriverLabel(): string {
    const name = getFirstName(this.trip().driver.name);
    return this.tripCall.callLabel(this.driverContact(), name);
  }

  handleCallDriver(): void {
    this.tripCall.call(this.driverContact(), this.trip().status);
  }
}
