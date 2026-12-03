import { translate } from '@jsverse/transloco';
import { DriverTrip } from '../../../core/models/driver.model';
import { SeatRequest } from '../../../core/models/seat-request.model';
import { RouteStop } from '../../../shared/components/ui/route-timeline/route-timeline';
import { getFirstName } from '../../matching/trip-driver/trip-driver';
import { formatTime } from '../../matching/trip-results';
import { TripRoute } from '../../../core/models/trip-route.model';
import { formatRouteArrival } from '../route-arrival';

// «Ana», «Ana y Leo», «Ana, Leo y Pía»
function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
}

// Las paradas del recorrido del conductor: su salida, dónde recoge y la
// llegada. En paradas, cada una con su hora y quién sube; en el camino, el
// punto de cada pasajero aceptado con su hora de recogida
export function buildDriverRouteStops(
  trip: Pick<DriverTrip, 'departureAt' | 'originName' | 'destinationName' | 'stops'>,
  accepted: readonly SeatRequest[],
  route: Pick<TripRoute, 'durationMin' | 'estimatedArrivalAt'> | null | undefined,
): RouteStop[] {
  const arrival = formatRouteArrival(trip.departureAt, route);
  // En la vuelta del campus suben todos en su salida: van en esa fila, no en
  // una aparte con el mismo parking
  const atDeparture = accepted
    .filter(({ direction }) => direction === 'from-campus')
    .map(({ passenger }) => getFirstName(passenger.name));
  const onTheWay = accepted.filter(({ direction }) => direction !== 'from-campus');
  const pickups =
    trip.stops.length > 0
      ? trip.stops.map<RouteStop>((stop) => {
          const boarding = accepted
            .filter(({ stopId }) => stopId === stop.id)
            .map(({ passenger }) => getFirstName(passenger.name));
          return {
            name: stop.name,
            detail:
              boarding.length > 0
                ? translate('screens.driverRouteStops.recoges', { value1: joinNames(boarding) })
                : translate('screens.driverRouteStops.aunSubeNadieAqui'),
            time: formatTime(stop.estimatedAt),
          };
        })
      : onTheWay.map<RouteStop>((request) => ({
          name: request.pickupName ?? translate('screens.driverRouteStops.puntoRecogida'),
          detail: translate('screens.driverRouteStops.recoges', {
            value1: getFirstName(request.passenger.name),
          }),
          ...(request.pickupAt && { time: formatTime(request.pickupAt) }),
        }));
  return [
    {
      name: trip.originName ?? 'Salida',
      detail:
        atDeparture.length > 0
          ? translate('screens.driverRouteStops.salesRecoges', { names: joinNames(atDeparture) })
          : translate('screens.driverRouteStops.salesAqui'),
      time: formatTime(trip.departureAt),
    },
    ...pickups,
    {
      name: trip.destinationName ?? translate('screens.driverRouteStops.destino'),
      detail: translate('screens.driverRouteStops.llegadaAproximada'),
      time: arrival,
    },
  ];
}
