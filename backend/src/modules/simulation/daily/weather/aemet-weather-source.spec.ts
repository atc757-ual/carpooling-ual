import {
  AemetWeatherSource,
  parseAemetNumber,
  weatherOf,
} from './aemet-weather-source';

const DATE = '2026-12-03';
const DATA_URL = 'https://opendata.aemet.es/opendata/sh/abc';

function answer(status: number, body: string, charset = 'utf-8'): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': `text/plain;charset=${charset}` },
  });
}

const ENVELOPE = JSON.stringify({ estado: 200, datos: DATA_URL });
const DAY = JSON.stringify([
  { fecha: DATE, nombre: 'ALMERÍA AEROPUERTO', prec: '3,2', tmax: '17,5' },
]);

describe('parseAemetNumber', () => {
  it('reads decimal commas and the «Ip» of tiny rain', () => {
    expect(parseAemetNumber('1,4')).toBe(1.4);
    expect(parseAemetNumber('Ip')).toBe(0);
    expect(parseAemetNumber('Varias')).toBeNull();
    expect(parseAemetNumber(undefined)).toBeNull();
  });
});

describe('weatherOf', () => {
  it('counts rain from 1 mm and needs the precipitation', () => {
    expect(weatherOf({ prec: '3,2', tmax: '17,5' })).toEqual({
      precipitationMm: 3.2,
      maxTempC: 17.5,
      isRainy: true,
    });
    expect(weatherOf({ prec: '0,4' })?.isRainy).toBe(false);
    expect(weatherOf({ tmax: '20' })).toBeNull();
  });
});

describe('AemetWeatherSource', () => {
  it('asks the station of Almería with the key and then reads the data', async () => {
    const fetchFn = jest
      .fn<Promise<Response>, [string, RequestInit]>()
      .mockResolvedValueOnce(answer(200, ENVELOPE))
      .mockResolvedValueOnce(
        answer(
          200,
          Buffer.from(DAY, 'latin1').toString('latin1'),
          'ISO-8859-15',
        ),
      );
    const source = new AemetWeatherSource('key', fetchFn);

    const day = await source.getDay(DATE);

    expect(day?.weather).toEqual({
      precipitationMm: 3.2,
      maxTempC: 17.5,
      isRainy: true,
    });
    const [firstUrl, firstInit] = fetchFn.mock.calls[0];
    expect(firstUrl).toContain(`/fechaini/${DATE}T00:00:00UTC/`);
    expect(firstUrl).toContain('/estacion/6325O');
    expect(firstInit.headers).toEqual({ api_key: 'key' });
    expect(fetchFn.mock.calls[1][0]).toBe(DATA_URL);
    expect(source.isAvailable).toBe(true);
  });

  it('gives nothing without a key, and never calls AEMET', async () => {
    const fetchFn = jest.fn<
      Promise<Response>,
      [string, { headers: Record<string, string> }]
    >();
    const source = new AemetWeatherSource(null, fetchFn);

    await expect(source.getDay(DATE)).resolves.toBeNull();
    expect(source.isAvailable).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([401, 429, 500])(
    'gives nothing when AEMET answers %i',
    async (status) => {
      const fetchFn = jest
        .fn<Promise<Response>, [string, RequestInit]>()
        .mockResolvedValue(answer(status, 'Unauthorized'));

      await expect(
        new AemetWeatherSource('key', fetchFn).getDay(DATE),
      ).resolves.toBeNull();
    },
  );

  it('gives nothing when the day is missing, not JSON or AEMET says no', async () => {
    const missingDay = jest
      .fn<Promise<Response>, [string, RequestInit]>()
      .mockResolvedValueOnce(answer(200, ENVELOPE))
      .mockResolvedValueOnce(answer(200, '[]'));
    const notJson = jest
      .fn<Promise<Response>, [string, RequestInit]>()
      .mockResolvedValue(answer(200, '<html>'));
    const noData = jest
      .fn<Promise<Response>, [string, RequestInit]>()
      .mockResolvedValue(answer(200, JSON.stringify({ estado: 404 })));

    for (const fetchFn of [missingDay, notJson, noData]) {
      await expect(
        new AemetWeatherSource('key', fetchFn).getDay(DATE),
      ).resolves.toBeNull();
    }
  });

  it('gives nothing when AEMET cannot be reached', async () => {
    const fetchFn = jest
      .fn<Promise<Response>, [string, RequestInit]>()
      .mockRejectedValue(new TypeError('fetch failed'));

    await expect(
      new AemetWeatherSource('key', fetchFn).getDay(DATE),
    ).resolves.toBeNull();
  });

  it('does not hide unexpected errors', async () => {
    const fetchFn = jest
      .fn<Promise<Response>, [string, RequestInit]>()
      .mockRejectedValue(new RangeError('boom'));

    await expect(
      new AemetWeatherSource('key', fetchFn).getDay(DATE),
    ).rejects.toThrow('boom');
  });
});
