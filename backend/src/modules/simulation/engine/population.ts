import type { ScenarioConfig } from '../scenario-config';
import { sampleStay } from './campus-schedule';
import { sampleOrigin } from './origins';
import {
  parameterOf,
  sampleStaffStay,
  STAFF_OCCUPANCY,
  staffCarUsersOf,
} from './staff';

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
// interesado en conducir frente a 44,2 % en ir de pasajero). La sensibilidad
// prueba 20/80, 35/65 y 50/50 (parameters.driverShare)
export const DRIVER_SHARE = 0.4;
// Personas por coche sin la app en los alumnos: 1,2, la ocupación media de
// los desplazamientos al trabajo (DGT e IDAE, «La movilidad al trabajo: un
// reto pendiente», 2019, p. 80). Corregido el 15/12/2026: el 1,97 de la
// encuesta de la UAL (2010) era el valor inicial orientativo y no es
// verosímil: en los desplazamientos urbanos en coche la ocupación media es de
// 1,3 y alrededor del 80 % de los coches lleva solo al conductor (mismo
// documento, p. 109; docs/supuestos-simulacion.md)
export const BASELINE_OCCUPANCY = 1.2;
const MAX_OCCUPANCY = 5;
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
  // S6: la ventana va solo hacia un lado, como en la app: a la ida, llegar a
  // su hora o antes; a la vuelta, salir a su hora o después. Sin el dato, la
  // ventana es simétrica (± windowMin), como en S1-S5
  isOneSidedWindow?: boolean;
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

// El azar de un día, en dos generadores con la misma semilla: el de las
// personas y, aparte, el de lo que sortea el escenario para ellas (la
// tolerancia de S3 y la capacidad de S4). Así ningún escenario mueve los
// sorteos de las personas y todos comparten población con su S0
export interface DayRandom {
  people: Random;
  traits: Random;
}

const TRAITS_SEED_MASK = 0x7a17;

export function createDayRandom(seed: number): DayRandom {
  return {
    people: createRandom(seed),
    traits: createRandom(seed ^ TRAITS_SEED_MASK),
  };
}

// S3: la tolerancia de cada usuario, al azar (draw, de 0 a 1) dentro del rango
// del escenario
function windowOf(config: ScenarioConfig, draw: number): number {
  const range = config.parameters.timeWindowRangeMin;
  if (Array.isArray(range) && range.length === 2) {
    const [min, max] = [Number(range[0]), Number(range[1])];
    return Math.round(min + draw * (max - min));
  }
  return config.timeWindowMin;
}

// S4: la capacidad de cada coche, una de las del escenario
function capacityOf(config: ScenarioConfig, draw: number): number {
  const capacities = config.parameters.vehicleCapacities;
  if (!Array.isArray(capacities) || capacities.length === 0) {
    return DEFAULT_CAPACITY;
  }
  return Number(capacities[Math.floor(draw * capacities.length)]);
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

// La ocupación de los alumnos se puede cambiar al lanzar una ejecución
// (parameters.baselineOccupancy), en el escenario y en la base: la
// sensibilidad prueba 1,2 y 1,3 (DGT e IDAE, 2019, pp. 80 y 109) y 1,97
// (encuesta de la UAL, 2010). Por debajo de una persona por coche no tiene
// sentido
function studentsOf(config: ScenarioConfig): Group {
  const occupancy = parameterOf(config, {
    name: 'baselineOccupancy',
    fallback: BASELINE_OCCUPANCY,
    max: MAX_OCCUPANCY,
  });
  return {
    sampleStay,
    occupancy: occupancy >= 1 ? occupancy : BASELINE_OCCUPANCY,
  };
}

function staffOf(config: ScenarioConfig): Group {
  return {
    sampleStay: (random) => sampleStaffStay(random, config),
    occupancy: STAFF_OCCUPANCY,
  };
}

// Un usuario y su papel. Consume siempre los mismos números de random.people en
// el mismo orden: con la misma semilla, el escenario y S0 tienen la misma
// población (semillas emparejadas). Lo que solo sortean algunos escenarios va
// con random.traits
function addCommuter(
  population: Population,
  id: string,
  context: {
    config: ScenarioConfig;
    random: DayRandom;
    role: Role;
    group: Group;
  },
): void {
  const { config, role, group } = context;
  const { people: random, traits } = context.random;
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
    windowMin: windowOf(config, traits()),
    ...(config.parameters.oneSidedWindow === true && {
      isOneSidedWindow: true,
    }),
    occupancy: group.occupancy,
  };
  const capacity = capacityOf(config, traits());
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
  random: DayRandom,
): Population {
  const ownCarShare = config.modalSplit.own_car ?? 0;
  const carUsers = Math.round(config.users * ownCarShare);
  const population: Population = {
    drivers: [],
    passengers: [],
    soloCommuters: [],
  };
  const students = studentsOf(config);
  const carRole: Role = {
    adoptionRate: config.adoptionRate,
    driverShare: parameterOf(config, {
      name: 'driverShare',
      fallback: DRIVER_SHARE,
      max: 1,
    }),
    isOtherMode: false,
  };
  for (let index = 0; index < carUsers; index += 1) {
    addCommuter(population, `u-${index}`, {
      config,
      random,
      role: carRole,
      group: students,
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
      group: students,
    });
  }
  return population;
}
