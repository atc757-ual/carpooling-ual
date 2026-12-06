// Cuánto tarda hoy el autobús de cada núcleo a la UAL, en minutos (DP-06):
// para medir lo que gana quien deja el bus por un coche compartido
// (indicador de colaboración, decidido por el autor el 06/12/2026). Es la
// mediana de las expediciones de la mañana en los horarios oficiales del
// Consorcio de Transportes de Andalucía, Área de Almería (siu.ctal.es, curso
// 2026-27, lunes a viernes en periodo escolar), de la parada del núcleo a
// Universidad Norte. Sin la espera ni el camino a la parada (limitación
// declarada: las líneas M-108 y M-109 tienen una sola expedición).
// Almería capital es provisional (Surbus, líneas 11 y 12: unos 25-30 min del
// centro; tiempo medio de los alumnos en la encuesta de la UAL de 2010, 29,41
// min). Los núcleos sin línea directa ni dato quedan fuera del indicador
export const BUS_MINUTES: Readonly<Record<string, number>> = {
  Almería: 30,
  // M-336: 45, 50, 60 y 60 min
  'Roquetas de Mar': 55,
  // M-356: 30, 30, 33, 35 y 38 min
  Aguadulce: 33,
  // M-356: 80, 83 y 91 min
  'El Ejido': 83,
  // M-108, una expedición: Huércal 08:09, Viator 08:11, Pechina 07:40 y
  // Universidad Norte 08:37
  'Huércal de Almería': 28,
  Viator: 26,
  Pechina: 57,
  // M-109, una expedición: Alhama 07:30, Gádor 07:40 y Universidad Norte 08:40
  Gádor: 60,
  'Alhama de Almería': 70,
};

// Los minutos del bus desde ese núcleo, o null si no hay dato
export function busMinutesOf(town: string | undefined): number | null {
  return town !== undefined && town in BUS_MINUTES ? BUS_MINUTES[town] : null;
}
