import { TripMatch } from '../../core/models/trip-match.model';
import { TripSearch } from '../../core/models/trip-search.model';
import { PARKING_P1, ROQUETAS } from './trip-search.testing';
import {
  formatTime,
  minutesBetween,
  toSearchRequest,
  toTripDetail,
  toTripResult,
} from './trip-results';

const SEARCH: TripSearch = {
  place: ROQUETAS,
  parking: PARKING_P1,
  direction: 'to-campus',
  date: '2026-10-27',
  time: '08:00',
  margin: 20,
  seats: 2,
};

const MATCH: TripMatch = {
  id: 't1',
  driver: {
    id: 'd1',
    name: 'Lucía Cortés',
    avatarKey: 'sun',
    tripCount: 12,
    rating: 4.8,
  },
  departureAt: new Date('2026-10-27T07:40:00').toISOString(),
  arrivalAt: new Date('2026-10-27T08:12:00').toISOString(),
  availableSeats: 1,
  offeredSeats: 3,
  detourMin: 4,
  pickupAt: null,
  stop: null,
  timeDifferenceMin: 12,
  score: 0.7,
  expectedDelayMin: null,
  vehicle: { brand: 'Seat', model: 'Ibiza', color: 'white' },
};

describe('trip results', () => {
  it('sends the search with the local date and time as an instant', () => {
    expect(toSearchRequest(SEARCH)).toEqual({
      place: { type: 'Point', coordinates: ROQUETAS.coordinates },
      parkingId: 'p1',
      direction: 'to-campus',
      desiredAt: new Date('2026-10-27T08:00:00').toISOString(),
      marginMin: 20,
      seats: 2,
    });
  });

  // Con rango de horas manda el rango, no el margen ±
  it('sends the time range instead of the margin when there is one', () => {
    const request = toSearchRequest({ ...SEARCH, range: 45 });

    expect(request).toEqual(expect.objectContaining({ rangeMin: 45 }));
    expect(request).not.toHaveProperty('marginMin');
  });

  it('keeps how far a trip is outside the range, and nothing when it is inside', () => {
    expect(toTripResult({ ...MATCH, minutesOutsideRange: -90 }, SEARCH).minutesOutsideRange).toBe(
      -90,
    );
    expect(toTripResult({ ...MATCH, minutesOutsideRange: null }, SEARCH)).not.toHaveProperty(
      'minutesOutsideRange',
    );
  });

  it('names the parking of the trip when it is not the searched one', () => {
    const p3 = { id: 'p3', name: 'Parking P3 (Este)' };
    const other = toTripResult({ ...MATCH, campusParking: p3 }, SEARCH);
    expect(other.otherParking).toBe('Parking P3 (Este)');
    expect(toTripDetail(other, SEARCH).destinationDetail).toBe('Parking P3 (Este)');

    const { id, name } = PARKING_P1;
    for (const campusParking of [{ id, name }, null, undefined]) {
      const same = toTripResult({ ...MATCH, campusParking }, SEARCH);
      expect(same).not.toHaveProperty('otherParking');
      expect(toTripDetail(same, SEARCH).destinationDetail).toBe(name);
    }
  });

  it('turns a trip of the API into a result row', () => {
    expect(toTripResult(MATCH, SEARCH)).toEqual({
      id: 't1',
      direction: 'to-campus',
      arrivalAt: MATCH.arrivalAt,
      departureTime: '07:40',
      arrivalTime: '08:12',
      origin: 'Roquetas de Mar',
      destination: 'Campus UAL · Parking P1',
      driver: {
        id: 'd1',
        name: 'Lucía Cortés',
        avatarKey: 'sun',
        tripCount: 12,
        rating: 4.8,
        isEmailVerified: true,
      },
      freeSeats: 1,
      offeredSeats: 3,
      pickupDetourMinutes: 4,
      passengerStop: ROQUETAS.name,
      vehicle: MATCH.vehicle,
    });
  });

  it('keeps the expected delay when the driver is still on another trip', () => {
    expect(toTripResult({ ...MATCH, expectedDelayMin: 12 }, SEARCH)).toMatchObject({
      expectedDelayMin: 12,
    });
  });

  it('puts the campus first when coming back', () => {
    const result = toTripResult(MATCH, { ...SEARCH, direction: 'from-campus' });

    expect([result.origin, result.destination]).toEqual([
      'Campus UAL · Parking P1',
      'Roquetas de Mar',
    ]);
  });

  it('builds the detail with the stops and the trip length', () => {
    const detail = toTripDetail(toTripResult(MATCH, SEARCH), SEARCH);

    expect(detail).toMatchObject({
      origin: 'Roquetas de Mar',
      originDetail: ROQUETAS.locality,
      destination: 'Campus UAL',
      destinationDetail: 'Parking P1',
      date: '2026-10-27',
      tripMinutes: 32,
    });
    expect(detail.vehicle).toEqual(MATCH.vehicle);
  });

  it('counts minutes and formats times', () => {
    expect(minutesBetween('23:50', '00:10')).toBe(20);
    expect(formatTime(new Date('2026-10-27T09:05:00').toISOString())).toBe('09:05');
  });
});
