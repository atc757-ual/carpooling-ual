import { ConfigService } from '@nestjs/config';
import type { Point } from 'typeorm';
import { OsrmClient, OsrmUnavailableError } from './osrm.client';

// Cliente de OSRM con fetch simulado: lo que pide y cómo interpreta cada
// respuesta (sin OSRM de verdad, que no está en el CI)
const ALMERIA_CENTRE: Point = {
  type: 'Point',
  coordinates: [-2.4597, 36.8381],
};
const UAL_CAMPUS: Point = { type: 'Point', coordinates: [-2.4048, 36.8295] };
const GEOMETRY = {
  type: 'LineString',
  coordinates: [
    [-2.4598, 36.838],
    [-2.4048, 36.8295],
  ],
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('OsrmClient', () => {
  const config = {
    getOrThrow: () => 'http://osrm:5000',
  } as unknown as ConfigService;
  const client = new OsrmClient(config);
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('asks for the driving route with its full GeoJSON geometry', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        code: 'Ok',
        routes: [{ distance: 7760, duration: 668.4, geometry: GEOMETRY }],
      }),
    );

    const route = await client.route(ALMERIA_CENTRE, UAL_CAMPUS);

    expect(route).toEqual({
      distanceKm: 7.76,
      durationMin: 11,
      geometry: GEOMETRY,
      source: 'osrm',
    });
    const [url] = fetchMock.mock.calls[0];
    expect(url).toBeInstanceOf(URL);
    expect((url as URL).href).toBe(
      'http://osrm:5000/route/v1/driving/-2.459700,36.838100;-2.404800,36.829500?overview=full&geometries=geojson',
    );
  });

  it('gives the minutes of every leg of a route through stops', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        code: 'Ok',
        routes: [
          {
            distance: 9000,
            duration: 840,
            geometry: GEOMETRY,
            legs: [{ duration: 180 }, { duration: 660 }],
          },
        ],
      }),
    );
    const stop: Point = { type: 'Point', coordinates: [-2.435, 36.834] };

    const { route, legsMin } = await client.routeWithLegs(
      ALMERIA_CENTRE,
      UAL_CAMPUS,
      [stop],
    );

    expect(legsMin).toEqual([3, 11]);
    expect(route.durationMin).toBe(14);
  });

  it('only puts numbers in the URL: anything else never reaches OSRM', async () => {
    const forged = {
      type: 'Point',
      coordinates: ['1/../../admin?', 36.8],
    } as unknown as Point;

    await expect(client.route(forged, UAL_CAMPUS)).rejects.toThrow(
      'OSRM unavailable: invalid coordinate 1/../../admin?',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives the minutes between every pair of points in one request', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        code: 'Ok',
        durations: [
          [0, 600],
          [630, 0],
        ],
      }),
    );

    const matrix = await client.durationMatrixMin([ALMERIA_CENTRE, UAL_CAMPUS]);

    expect(matrix).toEqual([
      [0, 10],
      [10.5, 0],
    ]);
    const [url] = fetchMock.mock.calls[0];
    expect((url as URL).href).toBe(
      'http://osrm:5000/table/v1/driving/-2.459700,36.838100;-2.404800,36.829500?annotations=duration',
    );
  });

  it('fails when two points of the matrix have no route between them', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        code: 'Ok',
        durations: [
          [0, null],
          [630, 0],
        ],
      }),
    );

    await expect(
      client.durationMatrixMin([ALMERIA_CENTRE, UAL_CAMPUS]),
    ).rejects.toThrow(new OsrmUnavailableError('no table (Ok)'));
  });

  it('fails when OSRM finds no route (400 with its own code)', async () => {
    fetchMock.mockResolvedValue(jsonResponse(400, { code: 'NoRoute' }));

    await expect(client.route(ALMERIA_CENTRE, UAL_CAMPUS)).rejects.toThrow(
      new OsrmUnavailableError('no route (NoRoute)'),
    );
  });

  it('fails on a server error', async () => {
    fetchMock.mockResolvedValue(jsonResponse(503, {}));

    await expect(client.route(ALMERIA_CENTRE, UAL_CAMPUS)).rejects.toThrow(
      'OSRM unavailable: HTTP 503',
    );
  });

  it('fails when OSRM is not reachable or times out', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(client.route(ALMERIA_CENTRE, UAL_CAMPUS)).rejects.toThrow(
      'OSRM unavailable: fetch failed',
    );
  });
});
