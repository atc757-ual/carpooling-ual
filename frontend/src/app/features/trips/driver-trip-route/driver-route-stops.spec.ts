import { initAppTranslations } from '../../../core/i18n/testing-transloco';
import { SeatRequest } from '../../../core/models/seat-request.model';
import { formatTime } from '../../matching/trip-results';
import { buildDriverRouteStops } from './driver-route-stops';

const TRIP = {
  departureAt: '2099-01-15T07:00:00.000Z',
  origin: { type: 'Point' as const, coordinates: [-2.405, 36.829] as [number, number] },
  originName: 'Roquetas de Mar',
  destinationName: 'Campus UAL · Parking P1 (Sur)',
  stops: [],
};

function accepted(name: string, extra: Partial<SeatRequest> = {}): SeatRequest {
  return {
    id: `r-${name}`,
    passenger: { id: `p-${name}`, name: `${name} Pérez` },
    status: 'accepted',
    ...extra,
  } as SeatRequest;
}

describe('buildDriverRouteStops', () => {
  beforeEach(() => initAppTranslations());

  it('goes from the start to the campus through each pickup point, with its time', () => {
    const stops = buildDriverRouteStops(
      TRIP,
      [accepted('Ana', { pickupName: 'Calle Real', pickupAt: '2099-01-15T07:12:00.000Z' })],
      { durationMin: 30, estimatedArrivalAt: null },
    );

    expect(stops).toEqual([
      { name: 'Roquetas de Mar', detail: 'Sales de aquí', time: formatTime(TRIP.departureAt) },
      {
        name: 'Calle Real',
        detail: 'Recoges a Ana',
        time: formatTime('2099-01-15T07:12:00.000Z'),
      },
      {
        name: 'Campus UAL · Parking P1 (Sur)',
        detail: 'Llegada aproximada',
        time: formatTime('2099-01-15T07:30:00.000Z'),
      },
    ]);
  });

  // En la vuelta del campus suben en su salida: en esa fila, sin repetirla
  it('picks up at the start on the way back, in the same row', () => {
    const stops = buildDriverRouteStops(
      TRIP,
      [
        accepted('Ana', { direction: 'from-campus' }),
        accepted('Leo', { direction: 'from-campus' }),
      ],
      null,
    );

    expect(stops.map((stop) => stop.name)).toEqual([
      'Roquetas de Mar',
      'Campus UAL · Parking P1 (Sur)',
    ]);
    expect(stops[0].detail).toBe('Sales de aquí y recoges a Ana y Leo');
  });

  // En la vuelta, dónde deja a cada uno: de la bajada más cercana al campus
  // a la más lejana; sin bajada (solicitudes anteriores), sin fila
  it('drops off each passenger on the way back, nearest first', () => {
    const stops = buildDriverRouteStops(
      TRIP,
      [
        accepted('Ana', {
          direction: 'from-campus',
          dropoffName: 'Avenida Carlos III, 12',
          dropoffLocation: { type: 'Point', coordinates: [-2.6, 36.75] },
        }),
        accepted('Leo', {
          direction: 'from-campus',
          dropoffName: 'Calle Real, 5',
          dropoffLocation: { type: 'Point', coordinates: [-2.45, 36.82] },
        }),
        accepted('Pía', { direction: 'from-campus' }),
      ],
      null,
    );

    expect(stops.map(({ name, detail }) => [name, detail])).toEqual([
      ['Roquetas de Mar', 'Sales de aquí y recoges a Ana, Leo y Pía'],
      ['Calle Real, 5', 'Dejas a Leo'],
      ['Avenida Carlos III, 12', 'Dejas a Ana'],
      ['Campus UAL · Parking P1 (Sur)', 'Llegada aproximada'],
    ]);
  });

  it('arrives when the API says: with the real start and the time stopped at each pickup', () => {
    const stops = buildDriverRouteStops(TRIP, [], {
      durationMin: 30,
      estimatedArrivalAt: '2099-01-15T07:34:00.000Z',
    });

    expect(stops.at(-1)?.time).toBe(formatTime('2099-01-15T07:34:00.000Z'));
    expect(buildDriverRouteStops(TRIP, [], null).at(-1)?.time).toBeUndefined();
  });

  it('lists every stop with its time and who boards there', () => {
    const trip = {
      ...TRIP,
      stops: [
        {
          id: 's1',
          position: 0,
          name: 'Av. Cabo de Gata',
          location: { type: 'Point' as const, coordinates: [-2.44, 36.83] as [number, number] },
          estimatedAt: '2099-01-15T07:08:00.000Z',
        },
        {
          id: 's2',
          position: 1,
          name: 'Ctra. Sacramento',
          location: { type: 'Point' as const, coordinates: [-2.41, 36.83] as [number, number] },
          estimatedAt: '2099-01-15T07:15:00.000Z',
        },
      ],
    };

    const stops = buildDriverRouteStops(
      trip,
      [accepted('Ana', { stopId: 's1' }), accepted('Leo', { stopId: 's1' })],
      undefined,
    );

    expect(stops.slice(1, 3)).toEqual([
      {
        name: 'Av. Cabo de Gata',
        detail: 'Recoges a Ana y Leo',
        time: formatTime('2099-01-15T07:08:00.000Z'),
      },
      {
        name: 'Ctra. Sacramento',
        detail: 'Aún no sube nadie aquí',
        time: formatTime('2099-01-15T07:15:00.000Z'),
      },
    ]);
    expect(stops.at(-1)?.time).toBeUndefined();
  });
});
