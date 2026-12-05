import type { Random } from './population';

// Cuándo llega la gente al campus y cuándo se va, por franjas de 30 minutos:
// dato de la UAL (DP-06). Son los dispositivos distintos que se conectan a
// eduroam por primera vez (llegadas) y por última vez (salidas) en cada franja
// el miércoles 04/11/2026, sin los encendidos todo el día ni los de fuera del
// campus. Solo recuentos agregados: el fichero del wifi no está en el
// repositorio
export const SLOT_MINUTES = 30;

export const ARRIVAL_FROM_MIN = 7 * 60;
// 07:00 a 21:00
export const ARRIVAL_COUNTS: readonly number[] = [
  35, 157, 395, 1239, 1528, 701, 666, 785, 932, 454, 428, 294, 309, 180, 170,
  243, 365, 593, 691, 318, 338, 249, 271, 182, 94, 65, 52, 65,
];
export const ARRIVAL_TO_MIN =
  ARRIVAL_FROM_MIN + ARRIVAL_COUNTS.length * SLOT_MINUTES;

export const DEPARTURE_FROM_MIN = 8 * 60;
// 08:00 a 22:00
export const DEPARTURE_COUNTS: readonly number[] = [
  53, 167, 264, 185, 252, 396, 437, 474, 619, 663, 828, 718, 591, 606, 332, 249,
  315, 277, 360, 398, 549, 559, 465, 619, 723, 567, 136, 45,
];
export const DEPARTURE_TO_MIN =
  DEPARTURE_FROM_MIN + DEPARTURE_COUNTS.length * SLOT_MINUTES;

// Lo mínimo que se queda alguien que viene en coche (supuesto declarado): la
// vuelta sale al menos una hora después de llegar
export const MIN_STAY_MIN = 60;

// Una franja al azar con probabilidad proporcional a su recuento (a partir de
// la franja first) y, dentro, un minuto al azar desde fromMin. Consume siempre
// dos números: las semillas emparejadas no se desalinean
function sampleSlot(
  random: Random,
  {
    counts,
    startMin,
    fromMin,
    toMin = startMin + counts.length * SLOT_MINUTES,
  }: {
    counts: readonly number[];
    startMin: number;
    fromMin: number;
    toMin?: number;
  },
): number {
  const first = Math.max(0, Math.floor((fromMin - startMin) / SLOT_MINUTES));
  const last = Math.min(
    counts.length - 1,
    Math.ceil((toMin - startMin) / SLOT_MINUTES) - 1,
  );
  const total = counts
    .slice(first, last + 1)
    .reduce((sum, count) => sum + count, 0);
  let target = random() * total;
  let slot = last;
  for (let index = first; index <= last; index += 1) {
    target -= counts[index];
    if (target < 0) {
      slot = index;
      break;
    }
  }
  const slotStart = startMin + slot * SLOT_MINUTES;
  const from = Math.max(slotStart, fromMin);
  const to = Math.min(slotStart + SLOT_MINUTES, toMin);
  return Math.min(to - 1, Math.floor(from + random() * (to - from)));
}

// La hora a la que quiere llegar, en minutos del día
export function sampleArrival(random: Random): number {
  return sampleSlot(random, {
    counts: ARRIVAL_COUNTS,
    startMin: ARRIVAL_FROM_MIN,
    fromMin: ARRIVAL_FROM_MIN,
  });
}

// La hora a la que quiere volver: con la curva de las salidas, pero no antes
// de MIN_STAY_MIN después de llegar
export function sampleDeparture(random: Random, arrivalMin: number): number {
  return sampleSlot(random, {
    counts: DEPARTURE_COUNTS,
    startMin: DEPARTURE_FROM_MIN,
    fromMin: Math.max(DEPARTURE_FROM_MIN, arrivalMin + MIN_STAY_MIN),
  });
}

// Una ventana del día, en minutos: [desde, hasta)
export type MinuteWindow = readonly [number, number];

// La llegada dentro de una ventana (la de un horario de movilidad), con la
// forma de la curva del wifi en ese tramo
export function sampleArrivalIn(random: Random, window: MinuteWindow): number {
  const [fromMin, toMin] = clampWindow(
    window,
    ARRIVAL_FROM_MIN,
    ARRIVAL_TO_MIN,
  );
  return sampleSlot(random, {
    counts: ARRIVAL_COUNTS,
    startMin: ARRIVAL_FROM_MIN,
    fromMin,
    toMin,
  });
}

// La vuelta dentro de una ventana, con la curva de las salidas y no antes de
// MIN_STAY_MIN después de llegar (si la ventana ya ha pasado, solo eso)
export function sampleDepartureIn(
  random: Random,
  { arrivalMin, window }: { arrivalMin: number; window: MinuteWindow },
): number {
  const earliest = arrivalMin + MIN_STAY_MIN;
  const [fromMin, toMin] = clampWindow(
    [Math.max(window[0], earliest), window[1]],
    DEPARTURE_FROM_MIN,
    DEPARTURE_TO_MIN,
  );
  if (fromMin >= toMin) {
    return sampleDeparture(random, arrivalMin);
  }
  return sampleSlot(random, {
    counts: DEPARTURE_COUNTS,
    startMin: DEPARTURE_FROM_MIN,
    fromMin,
    toMin,
  });
}

function clampWindow(
  [fromMin, toMin]: MinuteWindow,
  startMin: number,
  endMin: number,
): [number, number] {
  return [Math.max(fromMin, startMin), Math.min(toMin, endMin)];
}
