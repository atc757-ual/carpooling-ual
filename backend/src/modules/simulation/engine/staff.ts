import type { ScenarioConfig } from '../scenario-config';
import type { Random } from './population';

// El personal de la UAL en la simulación (DP-06, decidido por el autor el
// 06/12/2026). El wifi y la encuesta de alumnos no lo cuentan: va aparte, con
// sus propios valores, en todos los escenarios y también en S0 (semillas
// emparejadas). Adopción y reparto conductor/pasajero, los de los alumnos:
// la encuesta de la UAL no separa la disposición a compartir por grupo
//
// - Cuántos: PDI 964 y PTGAS 515 a 30/09/2024 (diagnóstico previo al II Plan
//   de Igualdad de la UAL, 2025). Se cambia con parameters.staffUsers (0, sin
//   personal)
// - En coche: 81,82 %; personas por coche sin la app: 1,32 (encuesta del
//   Observatorio de Movilidad de la UAL, 2010)
export const STAFF_USERS = 1479;
export const STAFF_CAR_SHARE = 0.8182;
export const STAFF_OCCUPANCY = 1.32;

// Turnos: las horas medias de la encuesta de la UAL (mañana 8:42-14:30, tarde
// 16:55-20:18; el reglamento del PAS de 2011 pone el horario general de 7:45
// a 15:15), con media hora arriba o abajo (supuesto declarado: la encuesta solo
// da las medias, y se toma la media hora de las franjas del resto del
// horario). El 80 % de mañana es un supuesto declarado: el reglamento pone
// el turno general por la mañana y el de tarde solo en algunos puestos; la
// sensibilidad prueba 70/30 y 90/10 (parameters.staffMorningShare)
export const STAFF_MORNING_SHARE = 0.8;
const SPREAD_MIN = 30;

interface Shift {
  arrivalMin: number;
  departureMin: number;
}

const at = (hour: number, minute = 0): number => hour * 60 + minute;

export const MORNING_SHIFT: Shift = {
  arrivalMin: at(8, 42),
  departureMin: at(14, 30),
};
export const AFTERNOON_SHIFT: Shift = {
  arrivalMin: at(16, 55),
  departureMin: at(20, 18),
};

// Un valor del escenario o, si no lo trae (o no vale), el de por defecto
export function parameterOf(
  config: ScenarioConfig,
  { name, fallback, max }: { name: string; fallback: number; max: number },
): number {
  const value = Number(config.parameters[name]);
  return Number.isFinite(value) && value >= 0 && value <= max
    ? value
    : fallback;
}

// Cuánto personal va en coche en el escenario
export function staffCarUsersOf(config: ScenarioConfig): number {
  const users = parameterOf(config, {
    name: 'staffUsers',
    fallback: STAFF_USERS,
    max: Number.MAX_SAFE_INTEGER,
  });
  return Math.round(users * STAFF_CAR_SHARE);
}

// La llegada y la vuelta de alguien del personal: su turno y, en cada hora,
// media hora arriba o abajo. Consume siempre tres números: las semillas
// emparejadas no se desalinean
export function sampleStaffStay(random: Random, config: ScenarioConfig): Shift {
  const morningShare = parameterOf(config, {
    name: 'staffMorningShare',
    fallback: STAFF_MORNING_SHARE,
    max: 1,
  });
  const shift = random() < morningShare ? MORNING_SHIFT : AFTERNOON_SHIFT;
  const around = (minute: number) =>
    Math.floor(minute - SPREAD_MIN + random() * 2 * SPREAD_MIN);
  return {
    arrivalMin: around(shift.arrivalMin),
    departureMin: around(shift.departureMin),
  };
}
