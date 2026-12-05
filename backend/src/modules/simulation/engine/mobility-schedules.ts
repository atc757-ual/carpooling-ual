import {
  MinuteWindow,
  sampleArrivalIn,
  sampleDepartureIn,
} from './campus-schedule';
import type { Random } from './population';

// Horarios de movilidad (DP-06; descritos por el autor el 28/11/2026 y
// decididos el 05/12/2026; validar con el director): cuándo se mueve cada
// grupo de la comunidad. No son perfiles de usuario («perfil» es conductor o
// pasajero). Cada persona sigue uno, sorteado por su peso, que fija su ventana
// de llegada y de vuelta; dentro de cada ventana, la hora sigue la curva real
// del wifi (campus-schedule.ts). Así la llegada y la vuelta de cada persona
// van relacionadas, que es lo que decide si dos personas comparten los dos
// tramos. Ventanas y pesos son supuestos declarados, elegidos para acercarse a
// las curvas del wifi (distancia de variación total de unos 0,12 en las
// llegadas y 0,18 en las salidas: el wifi cuenta todo el campus, también
// visitas cortas y quien no viene en coche); lo comprueba el test. Los pesos
// se pueden cambiar con parameters.mobilitySchedules ({ grado: 0.5, … })
export interface MobilitySchedule {
  code: string;
  arrival: MinuteWindow;
  departure: MinuteWindow;
  weight: number;
}

const at = (hour: number, minute = 0): number => hour * 60 + minute;

export const MOBILITY_SCHEDULES: readonly MobilitySchedule[] = [
  // Clases de mañana: llegadas hasta las 12:00 (las de media mañana) y vuelta
  // desde las 10:00 (el 18 % del wifi se va antes de las 12: una o dos clases)
  {
    code: 'grado',
    arrival: [at(7, 30), at(12)],
    departure: [at(10), at(15)],
    weight: 0.42,
  },
  // Se queda por la tarde (biblioteca: 8:30-21:00)
  {
    code: 'grado-alarga',
    arrival: [at(7, 30), at(12)],
    departure: [at(17), at(21)],
    weight: 0.1,
  },
  // Clases de tarde: llega desde mediodía (el 12 % del wifi llega entre las
  // 12:00 y las 14:30) y hasta el pico de las 15:00-16:30
  {
    code: 'grado-tarde',
    arrival: [at(12), at(17)],
    departure: [at(18), at(21, 30)],
    weight: 0.22,
  },
  // PDI y PTGAS de mañana
  {
    code: 'personal',
    arrival: [at(7, 30), at(9, 30)],
    departure: [at(14, 30), at(18)],
    weight: 0.1,
  },
  // Máster y doctorado: sesiones de tarde-noche (el 11 % del wifi llega
  // después de las 17:00)
  {
    code: 'master-doctorado',
    arrival: [at(15), at(20)],
    departure: [at(19), at(22)],
    weight: 0.16,
  },
];

// Los horarios con los pesos del escenario, si los trae (los que no nombra
// conservan el suyo); los pesos no tienen que sumar 1
export function schedulesOf(
  parameters: Record<string, unknown>,
): MobilitySchedule[] {
  const overrides = parameters.mobilitySchedules;
  if (overrides === null || typeof overrides !== 'object') {
    return [...MOBILITY_SCHEDULES];
  }
  const weights = overrides as Record<string, unknown>;
  return MOBILITY_SCHEDULES.map((schedule) => {
    const weight = Number(weights[schedule.code]);
    return Number.isFinite(weight) && weight >= 0
      ? { ...schedule, weight }
      : schedule;
  });
}

// Un horario al azar, con probabilidad proporcional a su peso. Consume
// siempre un número: las semillas emparejadas no se desalinean
export function pickSchedule(
  random: Random,
  schedules: readonly MobilitySchedule[],
): MobilitySchedule {
  const total = schedules.reduce((sum, { weight }) => sum + weight, 0);
  let target = random() * total;
  for (const schedule of schedules) {
    target -= schedule.weight;
    if (target < 0) {
      return schedule;
    }
  }
  return schedules.at(-1) ?? MOBILITY_SCHEDULES[0];
}

// La llegada y la vuelta de alguien con ese horario
export function sampleDay(
  random: Random,
  schedule: MobilitySchedule,
): { arrivalMin: number; departureMin: number } {
  const arrivalMin = sampleArrivalIn(random, schedule.arrival);
  const departureMin = sampleDepartureIn(random, {
    arrivalMin,
    window: schedule.departure,
  });
  return { arrivalMin, departureMin };
}
