import type { Random } from './population';

// Cuándo llega cada persona al campus y cuándo se va, por franjas de 30
// minutos: dato de la UAL (DP-06). Es la tabla de dispositivos distintos de
// eduroam por franja de primera conexión (llegada, filas) y de última
// conexión (salida, columnas) el miércoles 04/11/2026, día lectivo de grado y
// de máster (calendario académico 2026-27). Sin los encendidos todo el día,
// los de fuera del campus (Anecoop) ni las estancias de menos de una hora
// (MIN_STAY_MIN: gente de paso, no quien viene en coche; 1 h es la clase más
// corta en los horarios oficiales de 2026-27). Sortear la pareja,
// y no cada hora por separado, relaciona la llegada con la vuelta: salen solos
// quien viene a una o dos clases, quien alarga en la biblioteca o el máster
// de tarde. Solo recuentos agregados: el fichero del wifi no está en el
// repositorio. Quien se va y vuelve (un 9,5 % pasa 3 h o más sin conectarse)
// cuenta como una sola estancia (supuesto declarado)
export const SLOT_MINUTES = 30;

export const ARRIVAL_FROM_MIN = 7 * 60;
export const DEPARTURE_FROM_MIN = 8 * 60;

// Lo mínimo que se queda alguien que viene en coche (supuesto declarado): la
// vuelta sale al menos una hora después de llegar
export const MIN_STAY_MIN = 60;

// Filas: llegada de 07:00 a 21:00; columnas: salida de 08:00 a 22:00
// prettier-ignore
export const STAY_COUNTS: readonly (readonly number[])[] = [
  [1, 0, 0, 0, 1, 0, 0, 1, 2, 2, 4, 0, 7, 4, 3, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 4, 2, 1, 4, 1, 4, 5, 4, 9, 8, 13, 15, 26, 13, 4, 0, 0, 2, 0, 2, 1, 1, 2, 2, 3, 3, 0],
  [0, 0, 9, 10, 9, 10, 13, 13, 17, 12, 25, 24, 34, 37, 30, 7, 5, 3, 8, 8, 7, 9, 8, 9, 12, 4, 6, 2],
  [0, 0, 0, 38, 31, 51, 54, 54, 71, 76, 109, 97, 69, 86, 47, 21, 25, 11, 17, 21, 24, 27, 17, 31, 33, 20, 5, 1],
  [0, 0, 0, 0, 76, 109, 79, 88, 92, 115, 125, 90, 97, 86, 31, 18, 17, 22, 30, 23, 21, 32, 30, 30, 31, 27, 3, 5],
  [0, 0, 0, 0, 0, 47, 31, 36, 46, 47, 57, 54, 53, 30, 18, 10, 12, 11, 14, 18, 16, 10, 12, 25, 20, 9, 5, 1],
  [0, 0, 0, 0, 0, 0, 40, 35, 56, 43, 67, 68, 43, 36, 14, 4, 6, 4, 9, 9, 15, 9, 12, 14, 22, 11, 5, 0],
  [0, 0, 0, 0, 0, 0, 0, 65, 52, 75, 99, 51, 40, 29, 12, 14, 16, 15, 7, 15, 14, 23, 15, 13, 14, 14, 4, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 109, 120, 86, 65, 55, 61, 16, 15, 15, 10, 16, 18, 18, 19, 16, 26, 21, 21, 3, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 43, 46, 47, 23, 21, 8, 7, 4, 5, 6, 5, 10, 19, 7, 14, 12, 14, 1, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 46, 57, 23, 30, 11, 6, 6, 11, 10, 14, 8, 13, 7, 7, 17, 11, 1, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 38, 22, 18, 11, 7, 7, 3, 6, 7, 9, 10, 10, 10, 9, 9, 0, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 34, 32, 10, 5, 5, 8, 7, 9, 15, 10, 13, 3, 4, 9, 0, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 19, 4, 2, 7, 3, 2, 3, 6, 5, 7, 8, 6, 8, 4, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 11, 2, 10, 5, 6, 12, 3, 9, 7, 9, 9, 5, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 13, 7, 12, 13, 9, 12, 22, 10, 14, 20, 16, 7, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 14, 31, 22, 28, 32, 28, 12, 31, 37, 22, 11, 4],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 17, 36, 36, 54, 61, 49, 59, 102, 45, 9, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 42, 48, 52, 50, 55, 103, 104, 75, 12, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 24, 35, 32, 33, 32, 36, 29, 1, 2],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 44, 38, 34, 23, 38, 34, 8, 3],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 23, 23, 41, 39, 19, 5, 3],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 30, 37, 34, 20, 5, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 24, 25, 32, 1, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 16, 25, 2, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 1, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
];

export const ARRIVAL_TO_MIN =
  ARRIVAL_FROM_MIN + STAY_COUNTS.length * SLOT_MINUTES;
export const DEPARTURE_TO_MIN =
  DEPARTURE_FROM_MIN + STAY_COUNTS[0].length * SLOT_MINUTES;

const STAY_TOTAL = STAY_COUNTS.flat().reduce((sum, count) => sum + count, 0);

// Una casilla (llegada, salida) al azar, con probabilidad proporcional a su
// recuento
function pickCell(random: Random): [number, number] {
  let target = random() * STAY_TOTAL;
  let cell: [number, number] = [0, 0];
  STAY_COUNTS.some((row, arrivalSlot) =>
    row.some((count, departureSlot) => {
      cell = [arrivalSlot, departureSlot];
      target -= count;
      return target < 0;
    }),
  );
  return cell;
}

// La llegada y la vuelta de una persona, en minutos del día: una casilla de la
// tabla y, dentro de cada franja, un minuto al azar (la vuelta, al menos
// MIN_STAY_MIN después de llegar: la tabla solo tiene casillas que lo
// permiten). Consume siempre tres números: las semillas emparejadas no se
// desalinean
export function sampleStay(random: Random): {
  arrivalMin: number;
  departureMin: number;
} {
  const [arrivalSlot, departureSlot] = pickCell(random);
  const arrivalStart = ARRIVAL_FROM_MIN + arrivalSlot * SLOT_MINUTES;
  const arrivalMin = Math.floor(arrivalStart + random() * SLOT_MINUTES);
  const departureStart = DEPARTURE_FROM_MIN + departureSlot * SLOT_MINUTES;
  const from = Math.max(departureStart, arrivalMin + MIN_STAY_MIN);
  const to = departureStart + SLOT_MINUTES;
  const departureMin = Math.min(
    to - 1,
    Math.floor(from + random() * (to - from)),
  );
  return { arrivalMin, departureMin };
}
