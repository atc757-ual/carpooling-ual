// Asistencia de estudiantes de cada tipo de día, respecto al miércoles del
// wifi (04/11/2026, factor 1). Cada factor cita su fuente o se declara como
// supuesto y se prueba en el análisis de sensibilidad (DP-06). El personal
// viene todos los días laborables: estos factores no lo cambian.

export interface Factor {
  value: number;
  source: string | null;
  isAssumption: boolean;
}

// 2026-12-17: la lluvia ya no cambia el reparto modal
export const FACTORS_VERSION = 'day-factors@2026-12-17';

const assumption = (value: number): Factor => ({
  value,
  source: null,
  isAssumption: true,
});

// Lunes (1) a viernes (5). Supuesto: menos clases el lunes y sobre todo el
// viernes; contar las horas de clase de los horarios de grado queda para
// cuando lo pida la dirección (decidido con el autor el 09/12/2026)
export const ATTENDANCE_BY_WEEKDAY: Readonly<Record<number, Factor>> = {
  1: assumption(0.9),
  2: assumption(1),
  3: assumption(1),
  4: assumption(0.95),
  5: assumption(0.7),
};

// Exámenes: menos gente que en docencia, cada uno a su examen
export const EXAMS_ATTENDANCE = assumption(0.6);

// No lectivo (también los días de «otras actividades académicas»): solo una
// parte de estudiantes (biblioteca, tutorías, revisiones)
export const NON_TEACHING_ATTENDANCE = assumption(0.25);
