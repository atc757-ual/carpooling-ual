import { DETOUR_WEIGHT } from '../../matching/compatibility';
import { performance } from 'node:perf_hooks';
import type { ReplicaMetrics, TripStates } from '../simulation-metrics';
import type { SimulationJob } from '../runner/simulation-runner';
import type { ScenarioConfig } from '../scenario-config';
import { DEFAULT_MAX_DETOUR_M } from '../../trips/trip-timing';
import {
  Commuter,
  createDayRandom,
  createRandom,
  Driver,
  generatePopulation,
  Population,
  DayRandom,
  Random,
} from './population';
import {
  addPickup,
  findRide,
  Leg,
  PickupMode,
  RideMatch,
  RideOffer,
  stopsOf,
} from './ride-matcher';
import { LegTally, tallyLeg } from './leg-tally';
import { returnPopulationOf, returnsByBus, strandedOf } from './return-leg';
import {
  RealTripTally,
  realTripMetricsOf,
  realTripTallyOf,
} from './real-trip-tally';
import { TwinFeed } from './twin-feed';
import { legDriversOf, TwinTrip, twinTripsOf } from './twin-offers';
import type { SystemTwinSnapshot } from '../../digital-twin/model/twin-snapshot';
import {
  DELAY_SEED_MASK,
  type DelayTally,
  emptyDelayExposure,
  emptyDelayTally,
  LEAVE_RATE,
} from './delays';
import {
  DEFAULT_DELAY_THRESHOLD_MIN,
  type DelayedDay,
  twinAblationOf,
} from '../twin-ablation';
import {
  type DayOptions,
  recordLeg,
  tallyTimeOffset,
  runDelays,
  sumDelays,
} from './day-options';

export type { DayOptions } from './day-options';

// Lo que comparten los tramos de una réplica: el azar con su semilla, los
// tiempos de búsqueda y la copia del gemelo vivo de la que parte cada tramo
interface ReplicaContext {
  options: DayOptions;
  random: Random;
  searchMs: number[];
  twinSnapshot: SystemTwinSnapshot | null;
  // Los viajes de la copia que se pueden ofrecer (paso 2b)
  twinTrips: readonly TwinTrip[];
  // Peso del desvío en la puntuación (parameters.detourWeight; si no, el de
  // la plataforma): lo cambia el filtro por recompensa
  detourWeight: number;
}

interface LegResult extends LegTally, RealTripTally {
  // Quienes se quedan sin plaza en el emparejamiento del tramo, antes de los
  // retrasos: a la ida, para saber quién pide la vuelta (return-leg.ts)
  unmatchedIds: ReadonlySet<string>;
  // A la vuelta, quienes llegaron de pasajero y se quedan sin vuelta, y de
  // ellos, los que vuelven en bus
  strandedPassengers: number;
  busReturnPassengers: number;
  passengers: number;
  coveredPassengers: number;
  affectedPassengers: number;
  recoveredPassengers: number;
  trips: TripStates;
  delays: DelayTally | null;
}

export interface DayResult extends RealTripTally {
  // Solo con la opción de retrasos
  delays?: DelayTally;
  // Quienes iban en coche (los de otros modos van aparte)
  people: number;
  // Vehículos de los dos tramos (ida y vuelta)
  vehicles: number;
  returnVehicles: number;
  vehiclesBySlot: number[];
  // Tramos de pasajero (cada pasajero, a la ida y a la vuelta)
  passengers: number;
  coveredPassengers: number;
  matchingP95Ms: number;
  affectedPassengers: number;
  recoveredPassengers: number;
  // Quienes llegaron de pasajero y se quedan sin vuelta (return-leg.ts), y
  // de ellos, los que vuelven en bus: ese tramo no va en coche
  strandedPassengers: number;
  busReturnPassengers: number;
  trips: TripStates;
  // Tramos de quienes iban en otro modo: los que piden plaza, los que la
  // consiguen y los coches que salen de más
  otherModePassengers: number;
  otherModeCovered: number;
  addedVehicles: number;
  // De los que consiguen plaza, los que tienen el tiempo del bus de su núcleo
  // y los minutos que ganan en total frente al bus
  timedTrips: number;
  minutesSaved: number;
}

// Percentil 95 por el método del rango más cercano
function p95(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1];
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

// Modo de recogida del escenario (parameters.pickupMode): por el camino, si
// no dice otra cosa. A la vuelta, siempre por el camino, como en la plataforma
// El peso del desvío del escenario (0-1) o, sin él, el de la plataforma
export function detourWeightOf(config: ScenarioConfig): number {
  const value = Number(config.parameters.detourWeight);
  return Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : DETOUR_WEIGHT;
}

function pickupModeOf(config: ScenarioConfig, leg: Leg): PickupMode {
  return leg === 'to-campus' && config.parameters.pickupMode === 'stops'
    ? 'stops'
    : 'on_route';
}

// Cuánto se aparta el conductor por el camino (parameters.maxDetourM): el de
// la plataforma al publicar, si no dice otra cosa
function maxDetourMOf(config: ScenarioConfig): number {
  const value = Number(config.parameters.maxDetourM);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MAX_DETOUR_M;
}

function publish(
  feed: TwinFeed,
  offer: { driver: Driver; leg: Leg; config: ScenarioConfig },
): RideOffer {
  const { driver } = offer;
  feed.trip('trip.published', driver.id, {
    vehicleId: `v-${driver.id}`,
    status: 'published',
    seats: driver.seats,
    free: driver.seats,
  });
  return offerOf(offer);
}

// La oferta de un conductor, sin publicarla en el gemelo (los viajes de la
// copia ya están en él)
function offerOf({
  driver,
  leg,
  config,
}: {
  driver: Driver;
  leg: Leg;
  config: ScenarioConfig;
}): RideOffer {
  const pickupMode = pickupModeOf(config, leg);
  return {
    driver,
    leg,
    pickupMode,
    maxDetourM: maxDetourMOf(config),
    stops: pickupMode === 'stops' ? stopsOf(driver) : [],
    free: driver.seats,
    isCancelled: false,
    passengerIds: [],
    pickups: [],
  };
}

// Asigna al pasajero el mejor viaje y lo registra en el gemelo
function board(feed: TwinFeed, passenger: Commuter, match: RideMatch): void {
  const { offer, meetingPoint } = match;
  const { driver } = offer;
  offer.free -= 1;
  offer.passengerIds.push(passenger.id);
  addPickup(offer, meetingPoint);
  const tripId = driver.id;
  feed.request('request.created', passenger.id, { tripId, status: 'pending' });
  feed.request('request.accepted', passenger.id, {
    tripId,
    status: 'accepted',
  });
  feed.trip('trip.updated', tripId, {
    vehicleId: `v-${driver.id}`,
    status: 'confirmed',
    seats: driver.seats,
    free: offer.free,
  });
}

// Matching voraz por orden de hora deseada (de llegada a la ida y de salida a
// la vuelta); mide cada búsqueda (S2)
function matchAll(
  feed: TwinFeed,
  {
    passengers,
    offers,
    context: { searchMs, detourWeight, options },
  }: {
    passengers: readonly Commuter[];
    offers: readonly RideOffer[];
    context: ReplicaContext;
  },
): Commuter[] {
  const unmatched: Commuter[] = [];
  const hourOf = (commuter: Commuter): number =>
    offers[0]?.leg === 'from-campus'
      ? commuter.desiredDepartureMin
      : commuter.desiredArrivalMin;
  const ordered = [...passengers].sort((a, b) => hourOf(a) - hourOf(b));
  for (const passenger of ordered) {
    const startedAt = performance.now();
    const match = findRide(passenger, offers, detourWeight);
    searchMs.push(performance.now() - startedAt);
    if (match === null) {
      unmatched.push(passenger);
    } else {
      board(feed, passenger, match);
      if (options.timeOffsets) {
        tallyTimeOffset(
          options.timeOffsets[match.offer.leg],
          match.timeDifferenceMin,
        );
      }
    }
  }
  return unmatched;
}

// S5: cada conductor cancela con la probabilidad del escenario; sus
// pasajeros pierden la plaza y vuelven a buscar. Devuelve los afectados
function cancelSomeTrips(
  feed: TwinFeed,
  {
    offers,
    rate,
    random,
  }: { offers: readonly RideOffer[]; rate: number; random: Random },
): string[] {
  const affected: string[] = [];
  for (const offer of offers) {
    if (rate <= 0 || random() >= rate) {
      continue;
    }
    offer.isCancelled = true;
    const tripId = offer.driver.id;
    for (const passengerId of offer.passengerIds) {
      feed.request('request.cancelled', passengerId, {
        tripId,
        status: 'cancelled',
      });
      affected.push(passengerId);
    }
    offer.passengerIds = [];
    offer.pickups = [];
    offer.free = offer.driver.seats;
    feed.trip('trip.cancelled', tripId, {
      vehicleId: `v-${tripId}`,
      status: 'cancelled',
      seats: offer.driver.seats,
      free: offer.driver.seats,
    });
  }
  return affected;
}

// Cada viaje termina como en la plataforma: con pasajeros, se hace
// (trip.started y trip.finished); sin ninguno, caduca (trip.expired)
function closeTrips(feed: TwinFeed, offers: readonly RideOffer[]): void {
  for (const offer of offers.filter((o) => !o.isCancelled)) {
    const tripId = offer.driver.id;
    const state = {
      vehicleId: `v-${tripId}`,
      seats: offer.driver.seats,
      free: offer.free,
    };
    if (offer.passengerIds.length === 0) {
      feed.trip('trip.expired', tripId, { ...state, status: 'expired' });
      continue;
    }
    feed.trip('trip.started', tripId, { ...state, status: 'in_progress' });
    for (const passengerId of offer.passengerIds) {
      feed.request('request.boarded', passengerId, {
        tripId,
        status: 'accepted',
        isBoarded: true,
      });
    }
    feed.trip('trip.finished', tripId, { ...state, status: 'finished' });
  }
}

// Los estados finales de los viajes y los compartidos, según el gemelo (solo
// los que simula la réplica: los de la copia del gemelo vivo no cuentan)
function readTrips(feed: TwinFeed): {
  states: TripStates;
  sharedIds: Set<string>;
} {
  const states: TripStates = { finished: 0, expired: 0, cancelled: 0 };
  const sharedIds = new Set<string>();
  for (const trip of feed.twin.trips.values()) {
    if (feed.copiedTripIds.has(trip.id)) {
      continue;
    }
    if (trip.status === 'finished') {
      states.finished += 1;
      if (trip.passengersOnBoard > 0) {
        sharedIds.add(trip.id);
      }
    } else if (trip.status === 'expired') {
      states.expired += 1;
    } else if (trip.status === 'cancelled') {
      states.cancelled += 1;
    }
  }
  return { states, sharedIds };
}

// Un tramo del día (la ida o la vuelta) con su propio gemelo (DP-10). Los
// vehículos se leen del gemelo: los viajes compartidos que han terminado, más
// quienes van sin compartir (a 1,2 personas por coche)
function simulateLeg(
  leg: Leg,
  {
    population,
    config,
    context,
  }: {
    population: Population;
    config: ScenarioConfig;
    context: ReplicaContext;
  },
): LegResult {
  const feed = new TwinFeed(context.twinSnapshot);
  const { drivers, tallied } = legDriversOf(leg, {
    population,
    config,
    trips: context.twinTrips,
  });
  const offers = drivers.map((driver) =>
    feed.copiedTripIds.has(driver.id)
      ? offerOf({ driver, leg, config })
      : publish(feed, { driver, leg, config }),
  );
  const { random } = context;
  const firstUnmatched = matchAll(feed, {
    passengers: population.passengers,
    offers,
    context,
  });
  const rate = Number(config.parameters.cancellationRate ?? 0);
  const affectedIds = new Set(cancelSomeTrips(feed, { offers, rate, random }));
  const affected = population.passengers.filter((p) => affectedIds.has(p.id));
  const stillUnmatched = matchAll(feed, {
    passengers: affected,
    offers,
    context,
  });
  const { options, detourWeight } = context;
  const delayed = runDelays(options, {
    offers,
    passengers: population.passengers,
    detourWeight,
    board: (passenger, match) => board(feed, passenger, match),
    unboard: (offer, passengerId) =>
      feed.request('request.cancelled', passengerId, {
        tripId: offer.driver.id,
        status: 'cancelled',
      }),
  });
  closeTrips(feed, offers);

  const unmatched = [...firstUnmatched, ...stillUnmatched];
  recordLeg(options, {
    offers,
    unmatched,
    detourWeight,
    copiedIds: feed.copiedTripIds,
    delayed,
  });
  const { states, sharedIds } = readTrips(feed);
  const isReturn = leg === 'from-campus';
  const stranded = isReturn ? strandedOf(unmatched) : [];
  // A la vuelta, quien se queda sin plaza y tiene bus no suma ningún coche
  const byBus = isReturn ? unmatched.filter(returnsByBus) : [];
  const talliedUnmatched = unmatched.filter(
    (commuter) => !byBus.includes(commuter),
  );
  return {
    ...tallyLeg(leg, tallied, { unmatched: talliedUnmatched, sharedIds }),
    // Sin los que deja un retraso: la vuelta es otra solicitud, con otro
    // conductor, y así las dos variantes de HE2 tienen la misma tarde
    unmatchedIds: new Set(
      [...firstUnmatched, ...stillUnmatched].map(({ id }) => id),
    ),
    strandedPassengers: stranded.length,
    busReturnPassengers: byBus.length,
    passengers: population.passengers.length,
    coveredPassengers: population.passengers.length - unmatched.length,
    affectedPassengers: affected.length,
    recoveredPassengers: affected.length - stillUnmatched.length,
    trips: states,
    delays: delayed.tally,
    ...realTripTallyOf(offers),
  };
}

// Un día: la ida al campus por la mañana y la vuelta por la tarde, cada tramo
// emparejado por separado (quien se queda sin plaza en uno va en su coche en
// ese tramo, o en su modo si no iba en coche)
export function simulateDay(
  config: ScenarioConfig,
  random: DayRandom,
  twinSnapshot: SystemTwinSnapshot | null = null,
  options: DayOptions = {},
): DayResult {
  const population = generatePopulation(config, random);
  const context: ReplicaContext = {
    options,
    random: random.people,
    searchMs: [],
    twinSnapshot,
    twinTrips: twinTripsOf(twinSnapshot),
    detourWeight: detourWeightOf(config),
  };
  const toCampus = simulateLeg('to-campus', { population, config, context });
  const fromCampus = simulateLeg('from-campus', {
    population: returnPopulationOf(population, toCampus.unmatchedIds),
    config,
    context,
  });
  const legs = [toCampus, fromCampus];
  const sum = (pick: (leg: LegResult) => number): number =>
    legs.reduce((total, leg) => total + pick(leg), 0);
  const carPeople = [
    ...population.soloCommuters,
    ...population.drivers,
    ...population.passengers,
  ].filter((commuter) => commuter.isOtherMode !== true);
  return {
    people: carPeople.length,
    vehicles: sum((leg) => leg.vehicles),
    returnVehicles: fromCampus.vehicles,
    vehiclesBySlot: toCampus.vehiclesBySlot.map(
      (vehicles, index) => vehicles + fromCampus.vehiclesBySlot[index],
    ),
    passengers: sum((leg) => leg.passengers),
    coveredPassengers: sum((leg) => leg.coveredPassengers),
    matchingP95Ms: p95(context.searchMs),
    affectedPassengers: sum((leg) => leg.affectedPassengers),
    recoveredPassengers: sum((leg) => leg.recoveredPassengers),
    strandedPassengers: fromCampus.strandedPassengers,
    busReturnPassengers: fromCampus.busReturnPassengers,
    trips: {
      finished: sum((leg) => leg.trips.finished),
      expired: sum((leg) => leg.trips.expired),
      cancelled: sum((leg) => leg.trips.cancelled),
    },
    otherModePassengers: sum((leg) => leg.otherModePassengers),
    otherModeCovered: sum((leg) => leg.otherModeCovered),
    addedVehicles: sum((leg) => leg.addedVehicles),
    timedTrips: sum((leg) => leg.timedTrips),
    minutesSaved: sum((leg) => leg.minutesSaved),
    realOffered: sum((leg) => leg.realOffered),
    realUsed: sum((leg) => leg.realUsed),
    realCovered: sum((leg) => leg.realCovered),
    ...(options.delays && {
      delays: sumDelays([toCampus.delays, fromCampus.delays]),
    }),
  };
}

// S5: pasajeros afectados por una cancelación que encuentran otro viaje; sin
// afectados, la recuperación es completa
function recoveryPctOf(day: DayResult): number {
  if (day.affectedPassengers === 0) {
    return 100;
  }
  return round((day.recoveredPassengers / day.affectedPassengers) * 100);
}

function avoidedPct(base: number, scenario: number): number {
  return base > 0 ? round(((base - scenario) / base) * 100) : 0;
}

// S5 (con incidencias): el escenario con cancelaciones
function hasIncidents(config: ScenarioConfig): boolean {
  return Number(config.parameters.cancellationRate) > 0;
}

// El umbral del aviso de retraso de HE2 (parameters.delayThresholdMin; si no,
// el inicial de la plataforma)
function delayThresholdOf(config: ScenarioConfig): number {
  const threshold = Number(config.parameters.delayThresholdMin);
  return Number.isFinite(threshold) && threshold > 0
    ? threshold
    : DEFAULT_DELAY_THRESHOLD_MIN;
}

// HE2: el día de S5 con retrasos, con o sin gemelo. La misma semilla para la
// población y para los retrasos en las dos variantes (emparejadas)
function delayedDayOf(
  job: SimulationJob,
  { seed, hasTwin }: { seed: number; hasTwin: boolean },
): DelayedDay {
  const exposure = emptyDelayExposure();
  const day = simulateDay(
    job.scenario,
    createDayRandom(seed),
    job.twinSnapshot ?? null,
    {
      delays: {
        settings: {
          thresholdMin: delayThresholdOf(job.scenario),
          isRainy: false,
          leaveRate: LEAVE_RATE,
          hasTwin,
        },
        random: createRandom(seed ^ DELAY_SEED_MASK),
      },
      delayExposure: exposure,
    },
  );
  return { tally: day.delays ?? emptyDelayTally(), exposure };
}

// Una réplica: el escenario y la base (S0) con la misma semilla, es decir,
// con la misma población (semillas emparejadas). Los vehículos y la ocupación
// son los del día entero (ida y vuelta); cada persona que iba en coche hace
// dos viajes en coche, salvo quien vuelve en bus (return-leg.ts), y quien iba
// en otro modo, los tramos en que comparte
export function agentReplica(
  job: SimulationJob,
  index: number,
): ReplicaMetrics {
  const seed = job.seed + index;
  const snapshot = job.twinSnapshot ?? null;
  const day = simulateDay(job.scenario, createDayRandom(seed), snapshot);
  const base = simulateDay(job.baseline, createDayRandom(seed), snapshot);
  const metrics = replicaMetricsOf(day, base, {
    replica: index + 1,
    seed,
    scenario: job.scenario,
  });
  if (!hasIncidents(job.scenario)) {
    return metrics;
  }
  return {
    ...metrics,
    twinAblation: twinAblationOf(
      delayedDayOf(job, { seed, hasTwin: true }),
      delayedDayOf(job, { seed, hasTwin: false }),
    ),
  };
}

// Las métricas de un día frente a su base con la misma semilla (también las
// del día de la simulación diaria)
export function replicaMetricsOf(
  day: DayResult,
  base: DayResult,
  {
    replica,
    seed,
    scenario,
  }: { replica: number; seed: number; scenario: ScenarioConfig },
): ReplicaMetrics {
  const personTrips = (result: DayResult): number =>
    result.people * 2 -
    result.busReturnPassengers +
    result.otherModeCovered +
    result.addedVehicles;
  return {
    replica,
    seed,
    vehiclesUsed: Math.round(day.vehicles),
    baselineVehiclesUsed: Math.round(base.vehicles),
    vehiclesAvoidedPct: avoidedPct(base.vehicles, day.vehicles),
    returnVehiclesUsed: Math.round(day.returnVehicles),
    returnBaselineVehiclesUsed: Math.round(base.returnVehicles),
    requestsCoveredPct:
      day.passengers > 0
        ? round((day.coveredPassengers / day.passengers) * 100)
        : 0,
    averageOccupancy:
      day.vehicles > 0 ? round(personTrips(day) / day.vehicles) : 0,
    baselineAverageOccupancy:
      base.vehicles > 0 ? round(personTrips(base) / base.vehicles) : 0,
    matchingP95Ms: round(day.matchingP95Ms),
    recoveryPct: hasIncidents(scenario) ? recoveryPctOf(day) : null,
    strandedReturnPassengers: day.strandedPassengers,
    trips: day.trips,
    vehiclesBySlot: day.vehiclesBySlot.map(Math.round),
    baselineVehiclesBySlot: base.vehiclesBySlot.map(Math.round),
    realTrips: realTripMetricsOf(day, day.coveredPassengers),
    otherMode: {
      passengerTrips: day.otherModePassengers,
      coveredTrips: day.otherModeCovered,
      coveredPct:
        day.otherModePassengers > 0
          ? round((day.otherModeCovered / day.otherModePassengers) * 100)
          : 0,
      addedVehicles: day.addedVehicles,
      minutesSavedPerTrip:
        day.timedTrips > 0 ? round(day.minutesSaved / day.timedTrips) : 0,
    },
    // HE2 la añade agentReplica en S5 (la simulación diaria no la mide)
    twinAblation: null,
  };
}
