import type { DayWeather } from '../daily-simulation.types';

// De dónde sale el tiempo observado de un día (AEMET OpenData; en los tests,
// una fuente simulada). null si no hay dato: el día se simula sin tiempo
export const WEATHER_SOURCE = Symbol('WEATHER_SOURCE');

export interface WeatherSource {
  // Si puede dar datos (p. ej. hay clave): si no, no se repiten los días
  readonly isAvailable: boolean;
  getDay(date: string): Promise<{ weather: DayWeather; raw: object } | null>;
}

// Lluvia: 1 mm o más en el día
export const RAIN_THRESHOLD_MM = 1;
