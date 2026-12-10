import { Logger } from '@nestjs/common';
import type { DayWeather } from '../daily-simulation.types';
import { RAIN_THRESHOLD_MM, type WeatherSource } from './weather-source';

// Valores climatológicos diarios de AEMET OpenData en la estación de Almería
// Aeropuerto. Dos pasos: la API da la dirección de los datos y después se
// piden los datos. Los publica con unos días de retraso
const AEMET_URL = 'https://opendata.aemet.es/opendata/api';
export const AEMET_STATION = '6325O';
const OK = 200;

// Lo que usa de fetch: una dirección y sus cabeceras
type FetchFn = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<Response>;

interface AemetEnvelope {
  estado?: number;
  datos?: string;
}

interface AemetDay {
  fecha?: string;
  prec?: string;
  tmax?: string;
}

// AEMET da los números como texto con coma decimal, e «Ip» (inapreciable)
// cuando la precipitación es menor de 0,1 mm
export function parseAemetNumber(value: string | undefined): number | null {
  if (value === undefined) return null;
  if (value.trim() === 'Ip') return 0;
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

// Los datos vienen en ISO-8859-15, no en UTF-8
async function textOf(response: Response): Promise<string> {
  const charset = /charset=([^;]+)/i
    .exec(response.headers.get('content-type') ?? '')?.[1]
    ?.trim();
  const buffer = await response.arrayBuffer();
  return new TextDecoder(charset ?? 'utf-8').decode(buffer);
}

export function weatherOf(day: AemetDay): DayWeather | null {
  const precipitationMm = parseAemetNumber(day.prec);
  if (precipitationMm === null) return null;
  return {
    precipitationMm,
    maxTempC: parseAemetNumber(day.tmax),
    isRainy: precipitationMm >= RAIN_THRESHOLD_MM,
  };
}

export class AemetWeatherSource implements WeatherSource {
  private readonly logger = new Logger(AemetWeatherSource.name);

  constructor(
    private readonly apiKey: string | null,
    private readonly fetchFn: FetchFn = fetch,
  ) {}

  get isAvailable(): boolean {
    return this.apiKey !== null;
  }

  // null sin clave, si AEMET falla (401, 429…) o si aún no tiene el día: el
  // día se simula sin tiempo y se repite más tarde
  async getDay(
    date: string,
  ): Promise<{ weather: DayWeather; raw: object } | null> {
    if (this.apiKey === null) return null;
    const url =
      `${AEMET_URL}/valores/climatologicos/diarios/datos` +
      `/fechaini/${date}T00:00:00UTC/fechafin/${date}T23:59:59UTC` +
      `/estacion/${AEMET_STATION}`;
    const envelope = await this.fetchJson<AemetEnvelope>(url, {
      api_key: this.apiKey,
    });
    if (envelope?.estado !== OK || envelope.datos === undefined) return null;
    const days = await this.fetchJson<AemetDay[]>(envelope.datos, {});
    const day = Array.isArray(days)
      ? days.find((entry) => entry.fecha === date)
      : undefined;
    const weather = day === undefined ? null : weatherOf(day);
    return weather === null || day === undefined ? null : { weather, raw: day };
  }

  private async fetchJson<T>(
    url: string,
    headers: Record<string, string>,
  ): Promise<T | null> {
    let response: Response;
    try {
      response = await this.fetchFn(url, { headers });
    } catch (error: unknown) {
      // fetch lanza TypeError si no hay red o AEMET no responde
      if (error instanceof TypeError) {
        this.logger.warn(`AEMET could not be reached: ${error.message}`);
        return null;
      }
      throw error;
    }
    if (response.status !== OK) {
      this.logger.warn(`AEMET answered ${response.status}`);
      return null;
    }
    try {
      return JSON.parse(await textOf(response)) as T;
    } catch (error: unknown) {
      if (error instanceof SyntaxError) {
        this.logger.warn('AEMET answered with something that is not JSON');
        return null;
      }
      throw error;
    }
  }
}
