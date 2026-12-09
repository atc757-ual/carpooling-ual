import type { PlanePoint, Random } from './population';

// De dónde sale cada persona (DP-06): la procedencia de los usuarios de la
// UAL de la encuesta del Observatorio de Movilidad de la UAL (Secretaría de
// Sostenibilidad y Oficina Verde, «Proyecto piloto de coche compartido en la
// Universidad de Almería», junio de 2010). Los pesos son sus porcentajes; el
// 6,94 % de «otros» se reparte en proporción (supuesto declarado), porque los
// pesos no tienen que sumar 100. El punto de cada núcleo es el de CartoCiudad
// (IGN), salvo La Cañada y Retamar, que no salen como población (aproximados);
// cada persona sale de un punto al azar a menos de spreadKm de él (en los
// núcleos de costa, solo hacia el norte, para no caer en el mar)
interface OriginTown {
  name: string;
  weight: number;
  lat: number;
  lng: number;
  spreadKm: number;
  // Con el mar al sur: el punto sale del semicírculo norte (simplificación)
  isCoastal?: boolean;
}

// prettier-ignore
export const ORIGIN_TOWNS: readonly OriginTown[] = [
  { name: 'Almería', weight: 62.63, lat: 36.8432, lng: -2.4502, spreadKm: 3, isCoastal: true },
  { name: 'Roquetas de Mar', weight: 5.34, lat: 36.7609, lng: -2.6188, spreadKm: 1.5, isCoastal: true },
  { name: 'La Cañada', weight: 5.16, lat: 36.839, lng: -2.406, spreadKm: 0.8 },
  { name: 'Aguadulce', weight: 4.63, lat: 36.8127, lng: -2.5731, spreadKm: 1, isCoastal: true },
  { name: 'El Ejido', weight: 3.74, lat: 36.7696, lng: -2.8114, spreadKm: 1.5 },
  { name: 'Vícar', weight: 1.42, lat: 36.8311, lng: -2.6429, spreadKm: 1 },
  { name: 'Campohermoso', weight: 1.07, lat: 36.9376, lng: -2.1327, spreadKm: 1 },
  { name: 'Carboneras', weight: 1.07, lat: 36.9985, lng: -1.8955, spreadKm: 1, isCoastal: true },
  { name: 'Huércal de Almería', weight: 1.07, lat: 36.885, lng: -2.4393, spreadKm: 1 },
  { name: 'Pechina', weight: 1.07, lat: 36.917, lng: -2.4388, spreadKm: 1 },
  { name: 'Costacabana', weight: 0.89, lat: 36.8371, lng: -2.3841, spreadKm: 0.5, isCoastal: true },
  { name: 'El Alquián', weight: 0.89, lat: 36.8536, lng: -2.3541, spreadKm: 0.8, isCoastal: true },
  { name: 'Níjar', weight: 0.89, lat: 36.9636, lng: -2.2063, spreadKm: 1 },
  { name: 'El Parador', weight: 0.71, lat: 36.8002, lng: -2.601, spreadKm: 0.8 },
  { name: 'Gádor', weight: 0.71, lat: 36.9519, lng: -2.4916, spreadKm: 0.8 },
  { name: 'Viator', weight: 0.71, lat: 36.8877, lng: -2.4247, spreadKm: 0.8 },
  { name: 'Alhama de Almería', weight: 0.53, lat: 36.9573, lng: -2.5684, spreadKm: 0.8 },
  { name: 'Retamar', weight: 0.53, lat: 36.844, lng: -2.321, spreadKm: 0.8, isCoastal: true },
];

// El campus de La Cañada, el origen del plano
const CAMPUS = { lat: 36.8293, lng: -2.4045 };
const KM_PER_DEGREE = 111.32;

// Un punto en km respecto al campus (aproximación plana: basta a esta escala)
export function toPlane(lat: number, lng: number): PlanePoint {
  return {
    x:
      (lng - CAMPUS.lng) *
      KM_PER_DEGREE *
      Math.cos((CAMPUS.lat * Math.PI) / 180),
    y: (lat - CAMPUS.lat) * KM_PER_DEGREE,
  };
}

const TOTAL_WEIGHT = ORIGIN_TOWNS.reduce((sum, { weight }) => sum + weight, 0);
const CENTRES = ORIGIN_TOWNS.map(({ lat, lng }) => toPlane(lat, lng));

// Un origen al azar: un núcleo por su peso y un punto uniforme en su círculo
// (con el nombre del núcleo, para los tiempos del bus). Consume siempre tres
// números: las semillas emparejadas no se desalinean
export function sampleOrigin(random: Random): {
  point: PlanePoint;
  town: string;
} {
  let target = random() * TOTAL_WEIGHT;
  let index = ORIGIN_TOWNS.length - 1;
  for (let i = 0; i < ORIGIN_TOWNS.length; i += 1) {
    target -= ORIGIN_TOWNS[i].weight;
    if (target < 0) {
      index = i;
      break;
    }
  }
  const town = ORIGIN_TOWNS[index];
  const radius = town.spreadKm * Math.sqrt(random());
  const angle = random() * (town.isCoastal ? Math.PI : 2 * Math.PI);
  return {
    point: {
      x: CENTRES[index].x + radius * Math.cos(angle),
      y: CENTRES[index].y + radius * Math.sin(angle),
    },
    town: town.name,
  };
}
