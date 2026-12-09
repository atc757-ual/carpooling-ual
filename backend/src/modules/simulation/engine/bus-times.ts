// Cuánto tarda hoy el autobús de cada núcleo a la UAL, en minutos (DP-06):
// para medir lo que gana quien deja el bus por un coche compartido
// (indicador de colaboración, decidido por el autor el 06/12/2026). Es la
// mediana de las expediciones de la mañana, de lunes a viernes en periodo
// lectivo, de la parada del núcleo a la Universidad, en los horarios
// oficiales del curso 2026-27: Consorcio de Transportes de Andalucía, Área de
// Almería (siu.ctal.es), para las líneas interurbanas, y Surbus
// (surbusalmeria.es), para las urbanas. Sin la espera ni el camino a la
// parada (limitación declarada: las líneas M-108, M-109 y la expedición de
// Níjar de la M-211 tienen una sola salida por la mañana, y la L15 pasa cada
// hora y media)
// Los núcleos sin línea directa suman el tramo hasta la Estación Intermodal
// y el de la L19 de la Intermodal a la Universidad, sin la espera del
// trasbordo
const INTERMODAL_TO_CAMPUS_MIN = 25; // L19: sale de la Intermodal 25 min antes que de la Universidad, una cota superior

export const BUS_MINUTES: Readonly<Record<string, number>> = {
  // Surbus: L11 de Rambla - Celia Viñas (29 min) y L12 de Rambla 54 (23 min);
  // la media de las dos
  Almería: 26,
  // M-336: 45, 50, 60 y 60 min
  'Roquetas de Mar': 55,
  // L15: 7, 8 y 5 min
  'La Cañada': 7,
  // M-356: 30, 30, 33, 35 y 38 min
  Aguadulce: 33,
  // M-356: 80, 83 y 91 min
  'El Ejido': 83,
  // M-301 de Puebla de Vícar a la Intermodal: 45 y 46 min, y la L19
  Vícar: 46 + INTERMODAL_TO_CAMPUS_MIN,
  // M-211 a la Intermodal: 54, 54, 72 y 75 min, y la L19
  Campohermoso: 63 + INTERMODAL_TO_CAMPUS_MIN,
  // M-213 a la Intermodal: 66 min, y la L19
  Carboneras: 66 + INTERMODAL_TO_CAMPUS_MIN,
  // M-108, una expedición: Huércal 08:09, Viator 08:11, Pechina 07:40 y
  // Universidad Norte 08:37
  'Huércal de Almería': 28,
  Pechina: 57,
  // L18: 8 min cada 18 min (la L15, 7 min)
  Costacabana: 8,
  // L15: 22, 25 y 22 min
  'El Alquián': 22,
  // M-211, una expedición: Níjar 07:00 y la Intermodal 08:30, y la L19
  Níjar: 90 + INTERMODAL_TO_CAMPUS_MIN,
  // M-336: 35 y 43 min
  'El Parador': 39,
  // M-109, una expedición: Alhama 07:30, Gádor 07:40 y Universidad Norte 08:40
  Gádor: 60,
  Viator: 26,
  'Alhama de Almería': 70,
  // L15 desde Residencial Alborán: 34, 40 y 37 min
  Retamar: 37,
};

// Los minutos del bus desde ese núcleo, o null si no hay dato
export function busMinutesOf(town: string | undefined): number | null {
  return town !== undefined && town in BUS_MINUTES ? BUS_MINUTES[town] : null;
}
