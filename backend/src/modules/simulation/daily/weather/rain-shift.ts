import type { ScenarioConfig } from '../../scenario-config';
import type { Factor } from '../data/day-factors';
import type { DayWeather } from '../daily-simulation.types';

// Con lluvia, parte de quien viene en otro modo (a pie, en bici, en moto)
// pasa al coche o al bus, a partes iguales. Supuesto declarado (DP-06), a
// probar en la sensibilidad
export const RAIN_SHIFT: Factor = {
  value: 0.15,
  source: null,
  isAssumption: true,
};

const OTHER = 'other';
const OWN_CAR = 'own_car';
const PUBLIC_TRANSPORT = 'public_transport';

// El reparto modal sigue sumando lo mismo; sin lluvia, el escenario no cambia
export function applyRainShift(
  config: ScenarioConfig,
  weather: DayWeather | null,
  shift: Factor = RAIN_SHIFT,
): ScenarioConfig {
  const other = config.modalSplit[OTHER] ?? 0;
  if (weather?.isRainy !== true || other === 0) {
    return config;
  }
  const moved = other * shift.value;
  return {
    ...config,
    modalSplit: {
      ...config.modalSplit,
      [OTHER]: other - moved,
      [OWN_CAR]: (config.modalSplit[OWN_CAR] ?? 0) + moved / 2,
      [PUBLIC_TRANSPORT]:
        (config.modalSplit[PUBLIC_TRANSPORT] ?? 0) + moved / 2,
    },
  };
}
