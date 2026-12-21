import type { DriverAvailabilityService } from '../digital-twin/driver-availability.service';
import type { CampusParkingsService } from '../places/campus-parkings.service';
import type { UsersService } from '../users/users.service';
import type { VehiclesService } from '../users/vehicles.service';
import type { CandidateQuery, TripCandidate } from './candidate-source';
import { SearchTripsDto } from './dto/search-trips.dto';
import { MatchingService, withExpectedDelays } from './matching.service';

const PARKING_LOCATION = {
  type: 'Point' as const,
  coordinates: [-2.4045, 36.8322],
};
const SEARCH: SearchTripsDto = {
  place: { type: 'Point', coordinates: [-2.6, 36.76] },
  parkingId: 'p1',
  direction: 'to-campus',
  desiredAt: new Date('2026-10-28T08:10:00Z'),
};
// Llega a las 08:10 (07:40 + 25 min + 5 de desvío)
const CANDIDATE: TripCandidate = {
  tripId: 't1',
  driverId: 'd1',
  vehicleId: 'v1',
  departureAt: new Date('2026-10-28T07:40:00Z'),
  durationMin: 25,
  detourMin: 5,
  maxDetourMin: 10,
  offeredSeats: 3,
  availableSeats: 2,
  driverTripCount: 12,
  origin: { type: 'Point', coordinates: [-2.61, 36.75] },
  destination: PARKING_LOCATION,
  distanceKm: 0.4,
  pickupAt: null,
  stop: null,
};

describe('MatchingService', () => {
  const findCandidates = jest.fn();
  const getActive = jest.fn();
  const findActiveAt = jest.fn();
  const getPublicProfiles = jest.fn();
  const getRecognitionDetails = jest.fn();
  const busyUntil = jest.fn();
  const service = new MatchingService(
    { findCandidates },
    { getActive, findActiveAt } as unknown as CampusParkingsService,
    { getPublicProfiles } as unknown as UsersService,
    { getRecognitionDetails } as unknown as VehiclesService,
    { busyUntil } as unknown as DriverAvailabilityService,
  );

  // La víspera de las búsquedas: el corte de solicitudes no recorta la ventana
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date('2026-10-27T12:00:00Z') });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    getActive.mockResolvedValue({ id: 'p1', location: PARKING_LOCATION });
    findActiveAt.mockImplementation((points: unknown[]) =>
      Promise.resolve(
        points.map(() => ({
          id: 'p3',
          name: 'Parking P3 (Este)',
        })),
      ),
    );
    busyUntil.mockReturnValue(new Map());
    getPublicProfiles.mockResolvedValue(
      new Map([
        [
          'd1',
          {
            id: 'd1',
            name: 'Lucía Cortés',
            avatarKey: 'sun',
            preferences: {
              conversation: 'chatty',
              music: 'soft',
              smoking: 'no',
              pets: null,
            },
            driverRating: 4.8,
          },
        ],
      ]),
    );
    getRecognitionDetails.mockResolvedValue(
      new Map([['v1', { brand: 'Seat', model: 'Ibiza', color: 'blue' }]]),
    );
  });

  it('asks for departures up to 2 h before the arrival when going to campus', async () => {
    findCandidates.mockResolvedValue([CANDIDATE]);

    const [result] = await service.search('passenger-1', SEARCH);

    expect(findCandidates).toHaveBeenCalledWith({
      passengerId: 'passenger-1',
      place: SEARCH.place,
      campus: PARKING_LOCATION,
      direction: 'to-campus',
      departureFrom: new Date('2026-10-28T05:50:00Z'),
      departureTo: new Date('2026-10-28T08:30:00Z'),
      // Y solo los que pueden llegar en la ventana de ±20 min
      arrivalFrom: new Date('2026-10-28T07:50:00Z'),
      arrivalTo: new Date('2026-10-28T08:30:00Z'),
      // Primero los más cercanos a esa hora
      timeTarget: SEARCH.desiredAt,
      seats: 1,
    });
    expect(result.driverName).toBe('Lucía Cortés');
    expect(result.driverAvatarKey).toBe('sun');
    expect(result.driverPreferences).toEqual({
      conversation: 'chatty',
      music: 'soft',
      smoking: 'no',
      pets: null,
    });
    expect(result.driverRating).toBe(4.8);
    expect(result.vehicle).toEqual({
      brand: 'Seat',
      model: 'Ibiza',
      color: 'blue',
    });
    expect(result.match).toMatchObject({ score: 0.7, timeDifferenceMin: 0 });
    // El parking al que llega, por su destino (puede no ser el buscado)
    expect(findActiveAt).toHaveBeenCalledWith([PARKING_LOCATION]);
    expect(result.campusParking).toEqual({
      id: 'p3',
      name: 'Parking P3 (Este)',
    });
  });

  it('compares the departure when leaving the campus', async () => {
    findCandidates.mockResolvedValue([CANDIDATE]);

    const results = await service.search('passenger-1', {
      ...SEARCH,
      direction: 'from-campus',
      desiredAt: new Date('2026-10-28T07:40:00Z'),
      marginMin: 10,
      seats: 2,
    });

    const [query] = findCandidates.mock.calls[0] as [CandidateQuery];
    expect(query).toMatchObject({
      departureFrom: new Date('2026-10-28T07:30:00Z'),
      departureTo: new Date('2026-10-28T07:50:00Z'),
      seats: 2,
    });
    // Al volver se compara la salida: no hay ventana de llegada
    expect(query.arrivalFrom).toBeUndefined();
    expect(query.arrivalTo).toBeUndefined();
    expect(results).toHaveLength(1);
    // Al volver, el parking del que sale: su origen
    expect(findActiveAt).toHaveBeenCalledWith([CANDIDATE.origin]);
  });

  it('leaves out the trips past the request cutoff (10 min before departure)', async () => {
    jest.setSystemTime(new Date('2026-10-28T07:25:00Z'));
    findCandidates.mockResolvedValue([]);

    await service.search('passenger-1', {
      ...SEARCH,
      direction: 'from-campus',
      desiredAt: new Date('2026-10-28T07:40:00Z'),
      marginMin: 10,
    });

    const [query] = findCandidates.mock.calls[0] as [CandidateQuery];
    expect(query.departureFrom).toEqual(new Date('2026-10-28T07:35:00Z'));
    jest.setSystemTime(new Date('2026-10-27T12:00:00Z'));
  });

  it('lowers a trip whose driver is still on another trip, with its expected delay', async () => {
    // El conductor termina el otro viaje 12 min después de esta salida
    busyUntil.mockReturnValue(
      new Map([
        ['d1', new Date(CANDIDATE.departureAt.getTime() + 12 * 60_000)],
      ]),
    );
    findCandidates.mockResolvedValue([CANDIDATE]);

    const [result] = await service.search('passenger-1', SEARCH);

    expect(busyUntil).toHaveBeenCalledWith(['d1']);
    expect(result.match.candidate.expectedDelayMin).toBe(12);
    expect(result.match.score).toBeLessThan(0.7);
  });

  // El vehículo de un viaje puede desaparecer entre leer los candidatos y
  // leer los vehículos (p. ej., se borra la cuenta de su conductor): se
  // descarta ese viaje, no la búsqueda entera
  it('skips a trip whose vehicle is gone and keeps the rest', async () => {
    findCandidates.mockResolvedValue([
      CANDIDATE,
      { ...CANDIDATE, tripId: 't2', vehicleId: 'v-gone' },
    ]);

    const results = await service.search('passenger-1', SEARCH);

    expect(results.map(({ match }) => match.candidate.tripId)).toEqual(['t1']);
    expect(results[0].vehicle).toMatchObject({ brand: 'Seat' });
  });

  // Un viaje que sale a una hora y llega con su ruta y su desvío
  function leaving(
    tripId: string,
    departureAt: string,
    detourMin = 5,
  ): TripCandidate {
    return {
      ...CANDIDATE,
      tripId,
      departureAt: new Date(departureAt),
      detourMin,
    };
  }
  const tripIds = (matches: { match: { candidate: TripCandidate } }[]) =>
    matches.map(({ match }) => match.candidate.tripId);

  describe('with a time range', () => {
    it('asks for arrivals between the earliest and the latest, closest to the latest first', async () => {
      findCandidates.mockResolvedValue([
        // Llegan a las 08:00, 08:10 y 08:05
        leaving('at-08-00', '2026-10-28T07:30:00Z'),
        leaving('at-08-10', '2026-10-28T07:40:00Z'),
        leaving('at-08-05', '2026-10-28T07:38:00Z', 2),
      ]);

      const results = await service.search('passenger-1', {
        ...SEARCH,
        rangeMin: 30,
      });

      const [query] = findCandidates.mock.calls[0] as [CandidateQuery];
      expect(query).toMatchObject({
        arrivalFrom: new Date('2026-10-28T07:40:00Z'),
        arrivalTo: SEARCH.desiredAt,
        departureTo: SEARCH.desiredAt,
        timeTarget: SEARCH.desiredAt,
      });
      expect(findCandidates).toHaveBeenCalledTimes(1);
      expect(tripIds(results)).toEqual(['at-08-10', 'at-08-05', 'at-08-00']);
      expect(results.every((r) => r.minutesOutsideRange === undefined)).toBe(
        true,
      );
    });

    it('with nothing in the range, offers every earlier one of that day, closest first', async () => {
      findCandidates.mockResolvedValueOnce([]).mockResolvedValueOnce([
        // Llegan a las 06:00, 07:30, 07:00 y 05:00 del mismo día y a las
        // 23:30 (hora de Madrid) del día anterior
        leaving('at-06-00', '2026-10-28T05:30:00Z'),
        leaving('at-07-30', '2026-10-28T07:00:00Z'),
        leaving('at-07-00', '2026-10-28T06:30:00Z'),
        leaving('at-05-00', '2026-10-28T04:30:00Z'),
        leaving('day-before', '2026-10-27T22:00:00Z'),
      ]);

      const results = await service.search('passenger-1', {
        ...SEARCH,
        rangeMin: 30,
      });

      // La segunda consulta abre el día hacia atrás, nunca hacia después
      const [, query] = findCandidates.mock.calls.map(
        ([call]) => call as CandidateQuery,
      );
      expect(query.arrivalTo).toEqual(SEARCH.desiredAt);
      expect(tripIds(results)).toEqual([
        'at-07-30',
        'at-07-00',
        'at-06-00',
        'at-05-00',
      ]);
      // Cuánto antes del rango (de 07:40 a 08:10) llega cada uno
      expect(results.map((r) => r.minutesOutsideRange)).toEqual([
        -10, -40, -100, -160,
      ]);
    });

    it('coming back, asks for departures after the time and offers later ones of that day', async () => {
      findCandidates
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([leaving('at-09-00', '2026-10-28T09:00:00Z')]);

      const results = await service.search('passenger-1', {
        ...SEARCH,
        direction: 'from-campus',
        desiredAt: new Date('2026-10-28T07:40:00Z'),
        rangeMin: 30,
      });

      const [query] = findCandidates.mock.calls[0] as [CandidateQuery];
      expect(query).toMatchObject({
        departureFrom: new Date('2026-10-28T07:40:00Z'),
        departureTo: new Date('2026-10-28T08:10:00Z'),
      });
      expect(query.arrivalFrom).toBeUndefined();
      expect(tripIds(results)).toEqual(['at-09-00']);
      expect(results[0].minutesOutsideRange).toBe(50);
    });
  });

  it('drops the candidates that do not fit', async () => {
    findCandidates.mockResolvedValue([{ ...CANDIDATE, detourMin: 15 }]);

    expect(await service.search('passenger-1', SEARCH)).toEqual([]);
    expect(getPublicProfiles).toHaveBeenCalledWith([]);
    expect(getRecognitionDetails).toHaveBeenCalledWith([]);
  });
});

describe('withExpectedDelays', () => {
  const at = (minutes: number) =>
    new Date(CANDIDATE.departureAt.getTime() + minutes * 60_000);

  it('rounds the delay up and leaves alone the drivers free in time', () => {
    const [late, onTime, unknown] = withExpectedDelays(
      [
        CANDIDATE,
        { ...CANDIDATE, driverId: 'd2' },
        { ...CANDIDATE, driverId: 'd3' },
      ],
      new Map([
        ['d1', at(4.2)],
        ['d2', at(-1)],
      ]),
    );

    expect(late.expectedDelayMin).toBe(5);
    expect(onTime.expectedDelayMin).toBeUndefined();
    expect(unknown.expectedDelayMin).toBeUndefined();
  });
});
