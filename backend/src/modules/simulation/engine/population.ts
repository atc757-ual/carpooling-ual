import type { ScenarioConfig } from '../scenario-config';
import { sampleStay } from './campus-schedule';
import { sampleOrigin } from './origins';
import { sampleStaffStay, STAFF_OCCUPANCY, staffCarUsersOf } from './staff';

export {
  ARRIVAL_FROM_MIN,
  ARRIVAL_TO_MIN,
  DEPARTURE_FROM_MIN,
  DEPARTURE_TO_MIN,
} from './campus-schedule';

// Supuestos por defecto de la demanda sintética (DP-06), cada uno con su
// fuente; la llegada y la vuelta salen del wifi de la UAL (campus-schedule.ts)
// y el origen, de la procedencia de la encuesta de la UAL (origins.ts).
// Conductores frente a pasajeros entre quienes se apuntan: 40/60 (encuesta
// del campus de la Ohio State University, Park, Chen et al., 2018: 29,9 %
// interesado en conducir frente a 44,2 % en ir de pasajero)
const DRIVER_SHARE = 0.4;
// Personas por coche sin la app: 1,97 en los alumnos (encuesta de movilidad
// de la UAL, 2010; ya hay quien comparte coche)
export const BASELINE_OCCUPANCY = 1.97;
export const DEFAULT_CAPACITY = 4;

export type Random = () => number;

// Un punto en km respecto al campus (el campus es el origen)
export interface PlanePoint {
  x: number;
  y: number;
}

export interface Commuter {
  id: string;
  origin: PlanePoint;
  // Hora a la que quiere llegar, en minutos del día
  desiredArrivalMin: number;
  // Hora a la que quiere salir del campus para volver, en minutos del día
  desiredDepartureMin: number;
  windowMin: number;
  // Iba en transporte público o de otra forma (no en su coche): si se queda
  // sin compartir, sigue en su modo y no suma ningún coche
  isOtherMode?: boolean;
  // Personas por coche de su grupo si va solo en su coche, como hoy (sin el
  // dato, las de los alumnos: BASELINE_OCCUPANCY)
  occupancy?: number;
  // El núcleo de origen (origins.ts), para los tiempos del bus
  originTown?: string;
}

export interface Driver extends Commuter {
  // Plazas para pasajeros (la capacidad menos el conductor)
  seats: number;
  // Si sale como un viaje real de la copia del gemelo (paso 2b), su id: para
  // contar los pasajeros que cubren los viajes reales
  twinTripId?: string;
}

export interface Population {
  drivers: Driver[];
  passengers: Commuter[];
  // Quienes van en coche y no comparten
  soloCommuters: Commuter[];
}

// Generador pseudoaleatorio mulberry32: rápido y reproducible por semilla
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function between(random: Random, [min, max]: [number, number]): number {
  return min + random() * (max - min);
}

// S3: la tolerancia de cada usuario, al azar dentro del rango del escenario
function windowOf(config: ScenarioConfig, random: Random): number {
  const range = config.parameters.timeWindowRangeMin;
  if (Array.isArray(range) && range.length === 2) {
    return Math.round(between(random, [Number(range[0]), Number(range[1])]));
  }
  return config.timeWindowMin;
}

// S4: la capacidad de cada coche, una de las del escenario
function capacityOf(config: ScenarioConfig, random: Random): number {
  const capacities = config.parameters.vehicleCapacities;
  if (!Array.isArray(capacities) || capacities.length === 0) {
    return DEFAULT_CAPACITY;
  }
  // Una sola no se sortea: la población es la misma que sin fijarla
  if (capacities.length === 1) {
    return Number(capacities[0]);
  }
  return Number(capacities[Math.floor(random() * capacities.length)]);
}

// Un supuesto del escenario entre 0 y 1 (parameters); 0 si no lo trae
function shareOf(config: ScenarioConfig, name: string): number {
  const value = Number(config.parameters[name]);
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

// Quienes van en transporte público o de otra forma y se apuntan al
// carpooling (supuestos de DP-06, 0 por defecto): nonCarAdoptionRate, la parte
// que se apunta, y nonCarDriverShare, la de esos que tiene coche y lo sacaría
// si lo comparte
function otherModeSharesOf(config: ScenarioConfig): {
  adoptionRate: number;
  driverShare: number;
} {
  return {
    adoptionRate: shareOf(config, 'nonCarAdoptionRate'),
    driverShare: shareOf(config, 'nonCarDriverShare'),
  };
}

interface Role {
  adoptionRate: number;
  driverShare: number;
  isOtherMode: boolean;
}

// Alumnos o personal: cuándo viene y a cuántas personas por coche va hoy
interface Group {
  sampleStay: (random: Random) => { arrivalMin: number; departureMin: number };
  occupancy: number;
}

const STUDENTS: Group = {
  sampleStay,
  occupancy: BASELINE_OCCUPANCY,
};

function staffOf(config: ScenarioConfig): Group {
  return {
    sampleStay: (random) => sampleStaffStay(random, config),
    occupancy: STAFF_OCCUPANCY,
  };
}

// Un usuario y su papel. Consume siempre los mismos números aleatorios en el
// mismo orden: con la misma semilla, el escenario y S0 tienen la misma
// población (semillas emparejadas)
function addCommuter(
  population: Population,
  id: string,
  context: {
    config: ScenarioConfig;
    random: Random;
    role: Role;
    group: Group;
  },
): void {
  const { config, random, role, group } = context;
  // Todo se sortea siempre, adopte o no: el escenario y S0 consumen los
  // mismos números (semillas emparejadas)
  const stay = group.sampleStay(random);
  const origin = sampleOrigin(random);
  const commuter: Commuter = {
    id,
    origin: origin.point,
    originTown: origin.town,
    desiredArrivalMin: stay.arrivalMin,
    desiredDepartureMin: stay.departureMin,
    windowMin: windowOf(config, random),
    occupancy: group.occupancy,
  };
  const capacity = capacityOf(config, random);
  const isAdopter = random() < role.adoptionRate;
  const isDriver = random() < role.driverShare;
  if (role.isOtherMode) {
    commuter.isOtherMode = true;
  }
  if (!isAdopter) {
    // Quien no va en coche y no se apunta no cuenta: sigue en su modo
    if (!role.isOtherMode) {
      population.soloCommuters.push(commuter);
    }
  } else if (isDriver) {
    population.drivers.push({ ...commuter, seats: capacity - 1 });
  } else {
    population.passengers.push(commuter);
  }
}

// Los alumnos que van en coche propio y su papel; después, el personal que va
// en coche (staff.ts); y al final (para no cambiar los números de los
// primeros), los alumnos de otros modos que se apuntan. Sin esos supuestos,
// ni se generan
export function generatePopulation(
  config: ScenarioConfig,
  random: Random,
): Population {
  const ownCarShare = config.modalSplit.own_car ?? 0;
  const carUsers = Math.round(config.users * ownCarShare);
  const population: Population = {
    drivers: [],
    passengers: [],
    soloCommuters: [],
  };
  const carRole: Role = {
    adoptionRate: config.adoptionRate,
    driverShare: DRIVER_SHARE,
    isOtherMode: false,
  };
  for (let index = 0; index < carUsers; index += 1) {
    addCommuter(population, `u-${index}`, {
      config,
      random,
      role: carRole,
      group: STUDENTS,
    });
  }
  const staff = staffOf(config);
  const staffCarUsers = staffCarUsersOf(config);
  for (let index = 0; index < staffCarUsers; index += 1) {
    addCommuter(population, `s-${index}`, {
      config,
      random,
      role: carRole,
      group: staff,
    });
  }
  const otherMode = otherModeSharesOf(config);
  if (otherMode.adoptionRate === 0) {
    return population;
  }
  const otherUsers = config.users - carUsers;
  const otherRole: Role = { ...otherMode, isOtherMode: true };
  for (let index = 0; index < otherUsers; index += 1) {
    addCommuter(population, `o-${index}`, {
      config,
      random,
      role: otherRole,
      group: STUDENTS,
    });
  }
  return population;
}
