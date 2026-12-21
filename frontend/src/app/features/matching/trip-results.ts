import { TripDetail } from '../../core/models/trip-detail.model';
import { TripMatch, TripSearchRequest } from '../../core/models/trip-match.model';
import { TripResult } from '../../core/models/trip-result.model';
import { TripSearch } from '../../core/models/trip-search.model';
import { CAMPUS_NAME } from './campus';
import { dateTimeFormat } from '../../core/i18n/app-locale';

// La hora de un instante ISO en la zona del dispositivo: «07:40»
const TIME_FORMAT = () =>
  dateTimeFormat({
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

export function formatTime(isoDateTime: string): string {
  return TIME_FORMAT().format(new Date(isoDateTime));
}

// La búsqueda guardada (fecha y hora locales) como cuerpo de la API
export function toSearchRequest(search: TripSearch): TripSearchRequest {
  return {
    place: { type: 'Point', coordinates: search.place.coordinates },
    parkingId: search.parking.id,
    direction: search.direction,
    desiredAt: new Date(`${search.date}T${search.time}:00`).toISOString(),
    ...(search.range === undefined ? { marginMin: search.margin } : { rangeMin: search.range }),
    seats: search.seats,
  };
}

const MINUTES_PER_DAY = 24 * 60;

// Minutos entre dos horas «07:40» → «08:12» (32), también si pasa de medianoche
export function minutesBetween(from: string, to: string): number {
  const toMinutes = (time: string): number => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  };
  return (toMinutes(to) - toMinutes(from) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

// El detalle de un viaje de los resultados, con los datos de la búsqueda: el
// día, el sentido y, como detalle de cada parada, la localidad del pasajero
// y el parking del campus
export function toTripDetail(result: TripResult, search: TripSearch): TripDetail {
  const isToCampus = search.direction === 'to-campus';
  const placeDetail = search.place.locality;
  const campusDetail = result.otherParking ?? search.parking.name;
  return {
    ...result,
    origin: isToCampus ? search.place.name : CAMPUS_NAME,
    destination: isToCampus ? CAMPUS_NAME : search.place.name,
    date: search.date,
    direction: search.direction,
    originDetail: isToCampus ? placeDetail : campusDetail,
    destinationDetail: isToCampus ? campusDetail : placeDetail,
    tripMinutes: minutesBetween(result.departureTime, result.arrivalTime),
  };
}

// Un viaje de la API como fila de resultados: el trayecto sale de la búsqueda
// (la dirección del pasajero y el parking: el del viaje, que puede ser otro
// cercano al elegido). Todos los usuarios han verificado su correo UAL al
// registrarse
export function toTripResult(match: TripMatch, search: TripSearch): TripResult {
  const otherParking = otherParkingName(match, search);
  const campus = `${CAMPUS_NAME} · ${otherParking ?? search.parking.name}`;
  const isToCampus = search.direction === 'to-campus';
  return {
    id: match.id,
    direction: search.direction,
    arrivalAt: match.arrivalAt,
    departureTime: formatTime(match.departureAt),
    arrivalTime: formatTime(match.arrivalAt),
    origin: isToCampus ? search.place.name : campus,
    destination: isToCampus ? campus : search.place.name,
    driver: {
      id: match.driver.id,
      name: match.driver.name,
      avatarKey: match.driver.avatarKey,
      ...(match.driver.preferences ? { preferences: match.driver.preferences } : {}),
      tripCount: match.driver.tripCount,
      rating: match.driver.rating ?? undefined,
      isEmailVerified: true,
    },
    freeSeats: match.availableSeats,
    offeredSeats: match.offeredSeats,
    ...(match.expectedDelayMin && { expectedDelayMin: match.expectedDelayMin }),
    ...(typeof match.minutesOutsideRange === 'number' && {
      minutesOutsideRange: match.minutesOutsideRange,
    }),
    ...(otherParking !== undefined && { otherParking }),
    pickupDetourMinutes: match.detourMin,
    passengerStop: search.place.name,
    ...(match.pickupAt && { pickupTime: formatTime(match.pickupAt) }),
    ...(match.stop && {
      pickupStop: {
        id: match.stop.id,
        name: match.stop.name,
        walkingDistanceM: match.stop.walkingDistanceM,
      },
    }),
    vehicle: match.vehicle,
  };
}

// El nombre del parking del viaje si no es el buscado (si no se sabe, se da
// por bueno el buscado)
function otherParkingName(match: TripMatch, search: TripSearch): string | undefined {
  const parking = match.campusParking;
  return parking && parking.id !== search.parking.id ? parking.name : undefined;
}
