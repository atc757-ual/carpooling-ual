// Datos de la demo (solo para desarrollo): personas, vehículos y viajes
// inventados para grabar el vídeo y sacar capturas. Las posiciones son
// aproximadas (OSRM las lleva a la calle más cercana) y los repartos de horas
// y plazas son de ejemplo, no datos de la evaluación. El azar va con una
// semilla fija: cada demo:setup da la misma demo.

export const DEMO_PASSWORD = 'demo-ual-2026';
export const DEFAULT_DEMO_DRIVERS = 1000;
export const MAX_DEMO_DRIVERS = 5000;
const DEMO_SEED = 20261219;

export type LngLat = [number, number];

export interface DemoPlace {
  name: string;
  locality: string;
  location: LngLat;
}

// Dónde viven los conductores: cada salida, en un punto al azar a menos de
// radiusM del centro del sitio. En la costa, solo hacia el interior (norte)
interface Origin {
  name: string;
  locality: string;
  center: LngLat;
  radiusM: number;
  isCoastal: boolean;
  weight: number;
}

// El punto de encuentro de la demo: buscando desde esta dirección salen
// muchos viajes (Buscar solo enseña los que pasan a menos de lo que se
// aparta el conductor, 300 m por defecto)
export const MEETING_POINT: LngLat = [-2.46393, 36.84168];
export const MEETING_POINT_ADDRESS = 'Plaza Puerta de Purchena (Almería)';

const ORIGINS: readonly Origin[] = [
  {
    name: 'Almería',
    locality: 'Almería',
    center: MEETING_POINT,
    radiusM: 150,
    isCoastal: false,
    weight: 12,
  },
  {
    name: 'Almería',
    locality: 'Almería',
    center: [-2.455, 36.842],
    radiusM: 1800,
    isCoastal: true,
    weight: 38,
  },
  {
    name: 'Roquetas de Mar',
    locality: 'Roquetas de Mar',
    center: [-2.6148, 36.7642],
    radiusM: 1200,
    isCoastal: true,
    weight: 10,
  },
  {
    name: 'Aguadulce',
    locality: 'Roquetas de Mar',
    center: [-2.572, 36.816],
    radiusM: 800,
    isCoastal: true,
    weight: 7,
  },
  {
    name: 'El Ejido',
    locality: 'El Ejido',
    center: [-2.8143, 36.7763],
    radiusM: 1200,
    isCoastal: false,
    weight: 6,
  },
  {
    name: 'Huércal de Almería',
    locality: 'Huércal de Almería',
    center: [-2.438, 36.887],
    radiusM: 800,
    isCoastal: false,
    weight: 6,
  },
  {
    name: 'Vícar',
    locality: 'Vícar',
    center: [-2.643, 36.831],
    radiusM: 800,
    isCoastal: false,
    weight: 4,
  },
  {
    name: 'Viator',
    locality: 'Viator',
    center: [-2.426, 36.892],
    radiusM: 600,
    isCoastal: false,
    weight: 4,
  },
  {
    name: 'Benahadux',
    locality: 'Benahadux',
    center: [-2.459, 36.925],
    radiusM: 600,
    isCoastal: false,
    weight: 3,
  },
  {
    name: 'Retamar',
    locality: 'Almería',
    center: [-2.326, 36.835],
    radiusM: 600,
    isCoastal: true,
    weight: 5,
  },
  {
    name: 'Níjar',
    locality: 'Níjar',
    center: [-2.206, 36.966],
    radiusM: 600,
    isCoastal: false,
    weight: 3,
  },
  {
    name: 'El Alquián',
    locality: 'Almería',
    center: [-2.355, 36.852],
    radiusM: 600,
    isCoastal: false,
    weight: 2,
  },
];

export const CAMPUS_LOCALITY = 'La Cañada de San Urbano (Almería)';

export type DemoEngine = 'electric' | 'hybrid' | 'other';

export interface DemoPerson {
  firstName: string;
  lastName: string;
  email: string;
}

export interface DemoVehicle {
  brand: string;
  model: string;
  color: string;
  capacity: number;
  engine: DemoEngine;
}

export interface DemoDriver extends DemoPerson {
  vehicle: DemoVehicle;
}

const FIRST_NAMES: readonly string[] = [
  'Carlos',
  'María',
  'Javier',
  'Laura',
  'Antonio',
  'Ana',
  'David',
  'Elena',
  'Sergio',
  'Paula',
  'Manuel',
  'Carmen',
  'Pedro',
  'Lucía',
  'Alberto',
  'Marta',
  'Raúl',
  'Irene',
  'Daniel',
  'Sara',
  'Pablo',
  'Cristina',
  'Jorge',
  'Nuria',
  'Álvaro',
  'Rocío',
  'Miguel',
  'Alba',
  'Rubén',
  'Andrea',
  'Iván',
  'Claudia',
];
const SURNAMES: readonly string[] = [
  'Navarro',
  'López',
  'Moreno',
  'García',
  'Fernández',
  'Martínez',
  'Sánchez',
  'Romero',
  'Jiménez',
  'Hernández',
  'Díaz',
  'Álvarez',
  'Torres',
  'Ramírez',
  'Gómez',
  'Ruiz',
  'Muñoz',
  'Serrano',
  'Castro',
  'Ortega',
  'Gil',
  'Cano',
  'Vidal',
  'Prieto',
  'Molina',
  'Soler',
  'Campos',
  'Peña',
  'Lozano',
  'Marín',
  'Rubio',
  'Vega',
  'Mora',
  'Sáez',
  'Ibáñez',
  'Fuentes',
  'Cortés',
  'Reyes',
];

const VEHICLES: readonly DemoVehicle[] = [
  {
    brand: 'Seat',
    model: 'León',
    color: 'white',
    capacity: 5,
    engine: 'other',
  },
  {
    brand: 'Toyota',
    model: 'Corolla',
    color: 'grey',
    capacity: 5,
    engine: 'hybrid',
  },
  {
    brand: 'Renault',
    model: 'Clio',
    color: 'red',
    capacity: 5,
    engine: 'other',
  },
  {
    brand: 'Kia',
    model: 'Niro',
    color: 'blue',
    capacity: 5,
    engine: 'electric',
  },
  {
    brand: 'Peugeot',
    model: '208',
    color: 'black',
    capacity: 5,
    engine: 'other',
  },
  {
    brand: 'Dacia',
    model: 'Sandero',
    color: 'silver',
    capacity: 5,
    engine: 'other',
  },
  {
    brand: 'Volkswagen',
    model: 'Golf',
    color: 'grey',
    capacity: 5,
    engine: 'other',
  },
  {
    brand: 'Fiat',
    model: '500',
    color: 'white',
    capacity: 4,
    engine: 'hybrid',
  },
  {
    brand: 'Hyundai',
    model: 'Kona',
    color: 'green',
    capacity: 5,
    engine: 'electric',
  },
  {
    brand: 'Citroën',
    model: 'C3',
    color: 'blue',
    capacity: 5,
    engine: 'other',
  },
];

export function demoDriverEmail(index: number): string {
  return `demo.conductor${String(index + 1).padStart(4, '0')}@ual.es`;
}

// Nombres sin repetir: nombre y dos apellidos combinados por su posición
export function demoDrivers(count: number): DemoDriver[] {
  return Array.from({ length: count }, (_, index) => {
    const first = FIRST_NAMES[index % FIRST_NAMES.length];
    const surname1 = SURNAMES[index % SURNAMES.length];
    const surname2 =
      SURNAMES[
        (index * 7 + Math.floor(index / SURNAMES.length) + 3) % SURNAMES.length
      ];
    return {
      firstName: first,
      lastName: `${surname1} ${surname2}`,
      email: demoDriverEmail(index),
      vehicle: VEHICLES[index % VEHICLES.length],
    };
  });
}

// La pasajera con la que se graba y el pasajero que ya va en el viaje en
// curso (sin pasajeros, el viaje no se puede iniciar)
export const DEMO_PASSENGER: DemoPerson = {
  firstName: 'Lucía',
  lastName: 'Martín Reyes',
  email: 'demo.pasajera@ual.es',
};
// Administrador de la demo: activa «publicar varios días» y sirve para
// enseñar el panel
export const DEMO_ADMIN: DemoPerson = {
  firstName: 'Admin',
  lastName: 'Demo',
  email: 'demo.admin@ual.es',
};
export const DEMO_RIDER: DemoPerson = {
  firstName: 'Pablo',
  lastName: 'Ortega León',
  email: 'demo.pasajero@ual.es',
};

// El conductor del viaje de hoy, el que se pone en marcha con demo:drive:
// el primero (Carlos), de Aguadulce a P1
export const LIVE_DRIVER_INDEX = 0;
export const LIVE_DRIVER_EMAIL = demoDriverEmail(LIVE_DRIVER_INDEX);
export const LIVE_TRIP_PLACE: DemoPlace = {
  name: 'Aguadulce',
  locality: 'Roquetas de Mar',
  location: [-2.572, 36.816],
};
export const LIVE_TRIP_PARKING_INDEX = 0;
// Con al menos una hora de antelación, como pide la plataforma
export const LIVE_TRIP_LEAD_MIN = 65;

// Matrícula española con el formato actual (cuatro cifras y tres consonantes)
const PLATE_LETTERS = 'BCDFGHJKLMNPRSTVWXYZ';
export function demoPlate(index: number): string {
  const second = PLATE_LETTERS[Math.floor(index / 8000) % PLATE_LETTERS.length];
  const third = PLATE_LETTERS[index % PLATE_LETTERS.length];
  return `${String(1000 + (index % 8000)).padStart(4, '0')} D${second}${third}`;
}

// Generador pseudoaleatorio con semilla (mulberry32): la misma demo cada vez
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T extends { weight: number }>(items: readonly T[], r: number): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let left = r * total;
  for (const item of items) {
    left -= item.weight;
    if (left < 0) {
      return item;
    }
  }
  return items[items.length - 1];
}

const METERS_PER_DEGREE_LAT = 111_320;

function randomPlace(origin: Origin, random: () => number): DemoPlace {
  const distance = origin.radiusM * Math.sqrt(random());
  // En la costa, solo hacia el interior: ángulos entre 0 y 180 grados
  const angle = random() * Math.PI * (origin.isCoastal ? 1 : 2);
  const [lng, lat] = origin.center;
  const dLat = (distance * Math.sin(angle)) / METERS_PER_DEGREE_LAT;
  const dLng =
    (distance * Math.cos(angle)) /
    (METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180));
  return {
    name: origin.name,
    locality: origin.locality,
    location: [round6(lng + dLng), round6(lat + dLat)],
  };
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

// Franjas de llegada al campus y de salida del campus, con su peso
interface TimeBand {
  fromMin: number;
  toMin: number;
  weight: number;
}
const ARRIVAL_BANDS: readonly TimeBand[] = [
  { fromMin: 7 * 60 + 45, toMin: 8 * 60 + 30, weight: 25 },
  { fromMin: 8 * 60 + 30, toMin: 9 * 60 + 30, weight: 35 },
  { fromMin: 9 * 60 + 30, toMin: 11 * 60 + 30, weight: 18 },
  { fromMin: 11 * 60 + 30, toMin: 14 * 60, weight: 12 },
  { fromMin: 14 * 60, toMin: 18 * 60, weight: 10 },
];
const DEPARTURE_BANDS: readonly TimeBand[] = [
  { fromMin: 13 * 60, toMin: 14 * 60 + 30, weight: 30 },
  { fromMin: 14 * 60 + 30, toMin: 16 * 60, weight: 20 },
  { fromMin: 16 * 60, toMin: 18 * 60 + 30, weight: 20 },
  { fromMin: 18 * 60 + 30, toMin: 21 * 60, weight: 30 },
];
const SEATS: readonly { seats: number; weight: number }[] = [
  { seats: 1, weight: 20 },
  { seats: 2, weight: 35 },
  { seats: 3, weight: 30 },
  { seats: 4, weight: 15 },
];

// Minutos desde medianoche, redondeados a 5
function randomMinute(
  bands: readonly TimeBand[],
  random: () => number,
): number {
  const band = pick(bands, random());
  const minute = band.fromMin + random() * (band.toMin - band.fromMin);
  return Math.round(minute / 5) * 5;
}

// Lo que publica cada conductor: una ida (con la hora de llegada) y su vuelta
// (con la de salida), los mismos días de la semana que viene
export interface DemoDriverPlan {
  driverIndex: number;
  place: DemoPlace;
  parkingIndex: number;
  seats: number;
  // Minutos desde medianoche
  arrivalMinute: number;
  departureMinute: number;
  // Posiciones en demoWeekdays, de menor a mayor
  dayIndexes: number[];
}

export const DEMO_WEEKDAYS = 5;
const MAX_DAYS_PER_DRIVER = 4;

// Los días laborables (sin sábados ni domingos) desde el primero, incluido
// si lo es, a medianoche en la hora local del equipo
export function demoWeekdays(first: Date, count = DEMO_WEEKDAYS): Date[] {
  const days: Date[] = [];
  const day = new Date(first);
  day.setHours(0, 0, 0, 0);
  while (days.length < count) {
    if (day.getDay() !== 0 && day.getDay() !== 6) {
      days.push(new Date(day));
    }
    day.setDate(day.getDate() + 1);
  }
  return days;
}

// La plataforma publica hasta 31 días desde hoy: la semana de la demo tiene
// que empezar a tiempo de caber entera
export const MAX_DEMO_START_DAYS = 21;

// El primer día de la demo: el indicado (AAAA-MM-DD) o, si no, mañana. Entre
// mañana y MAX_DEMO_START_DAYS días desde hoy
export function demoStart(now: Date, raw?: string): Date {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (raw === undefined) {
    return tomorrow;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const start = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : null;
  const latest = new Date(today);
  latest.setDate(latest.getDate() + MAX_DEMO_START_DAYS);
  if (
    start === null ||
    localDate(start) !== raw ||
    start < tomorrow ||
    start > latest
  ) {
    throw new Error(
      `Use --start=YYYY-MM-DD between ${localDate(tomorrow)} and ${localDate(latest)}`,
    );
  }
  return start;
}

// Entre 1 y 4 de los días, al azar
function randomDays(random: () => number): number[] {
  const wanted = 1 + Math.floor(random() * MAX_DAYS_PER_DRIVER);
  const all = Array.from({ length: DEMO_WEEKDAYS }, (_, index) => index);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, wanted).sort((x, y) => x - y);
}

export function demoDriverPlans(
  driverCount: number,
  parkingCount: number,
): DemoDriverPlan[] {
  const random = seededRandom(DEMO_SEED);
  return Array.from({ length: driverCount }, (_, driverIndex) => ({
    driverIndex,
    place: randomPlace(pick(ORIGINS, random()), random),
    parkingIndex: Math.floor(random() * parkingCount),
    seats: pick(SEATS, random()).seats,
    arrivalMinute: randomMinute(ARRIVAL_BANDS, random),
    departureMinute: randomMinute(DEPARTURE_BANDS, random),
    dayIndexes: randomDays(random),
  }));
}

// Ese día a esa hora (minutos desde medianoche)
export function atMinute(day: Date, minuteOfDay: number): Date {
  const date = new Date(day);
  date.setHours(Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, 0);
  return date;
}

// AAAA-MM-DD en la hora local, como los días que se repiten al publicar
export function localDate(day: Date): string {
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${date}`;
}

const EARTH_RADIUS_M = 6_371_000;

export function distanceM([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

// Puntos a lo largo de la ruta, cada stepM metros, con el último en el final:
// las posiciones que manda demo:drive, como haría el móvil del conductor
export function pointsAlong(path: readonly LngLat[], stepM: number): LngLat[] {
  if (path.length === 0) {
    return [];
  }
  const points: LngLat[] = [path[0]];
  let sinceLast = 0;
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    const segment = distanceM(from, to);
    let covered = 0;
    while (segment - covered >= stepM - sinceLast) {
      covered += stepM - sinceLast;
      const t = covered / segment;
      points.push([
        from[0] + (to[0] - from[0]) * t,
        from[1] + (to[1] - from[1]) * t,
      ]);
      sinceLast = 0;
    }
    sinceLast += segment - covered;
  }
  const last = path[path.length - 1];
  const tail = points[points.length - 1];
  if (tail[0] !== last[0] || tail[1] !== last[1]) {
    points.push(last);
  }
  return points;
}
