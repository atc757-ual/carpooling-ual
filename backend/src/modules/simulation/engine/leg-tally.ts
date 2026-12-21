import { busMinutesOf } from './bus-times';
import { BASELINE_OCCUPANCY, Commuter, Population } from './population';
import { travelMin, type Leg } from './ride-matcher';
import { slotOf, SLOT_COUNT } from './day-slots';

const CAMPUS = { x: 0, y: 0 };

// Lo que deja un tramo (la ida o la vuelta): los vehículos y, aparte, lo de
// quienes iban en transporte público o de otra forma (accesibilidad)
export interface LegTally {
  vehicles: number;
  vehiclesBySlot: number[];
  // Pasajeros de otros modos que piden plaza y los que la consiguen
  otherModePassengers: number;
  otherModeCovered: number;
  // Coches que salen de más: los de quien iba en otro modo y conduce porque
  // ha conseguido pasajeros
  addedVehicles: number;
  // Colaboración: de los pasajeros de otros modos con plaza, los que tienen
  // el tiempo del bus de su núcleo (bus-times.ts) y los minutos que ganan en
  // total frente al bus
  timedTrips: number;
  minutesSaved: number;
}

// Lo que gana quien deja el bus: los minutos del bus de su núcleo menos los
// del coche de su casa al campus (sin el desvío del conductor para recoger a
// otros, que no pasa de 10 min: aproximación declarada)
function busTimeSaved(covered: readonly Commuter[]): {
  timedTrips: number;
  minutesSaved: number;
} {
  let timedTrips = 0;
  let minutesSaved = 0;
  for (const passenger of covered) {
    const busMin = busMinutesOf(passenger.originTown);
    if (busMin !== null) {
      timedTrips += 1;
      minutesSaved += busMin - travelMin(passenger.origin, CAMPUS);
    }
  }
  return { timedTrips, minutesSaved };
}

// Quien iba en coche y no comparte (no adopta, se queda sin plaza o conduce
// sin pasajeros) viaja como hoy: a las personas por coche de su grupo (1,2
// los alumnos, DGT e IDAE, y 1,32 el personal, encuesta de la UAL). Quien
// iba en otro modo y no comparte sigue en su modo: no suma ningún coche. Un
// viaje compartido es un coche entero. Quien vuelve en bus porque se quedó
// sin vuelta no llega aquí (return-leg.ts)
export function tallyLeg(
  leg: Leg,
  population: Population,
  outcome: { unmatched: readonly Commuter[]; sharedIds: ReadonlySet<string> },
): LegTally {
  const { unmatched, sharedIds } = outcome;
  const shared = population.drivers.filter(({ id }) => sharedIds.has(id));
  const alone = [
    ...population.soloCommuters,
    ...unmatched,
    ...population.drivers.filter(({ id }) => !sharedIds.has(id)),
  ].filter((commuter) => commuter.isOtherMode !== true);
  const vehiclesBySlot = new Array<number>(SLOT_COUNT).fill(0);
  let aloneVehicles = 0;
  for (const commuter of alone) {
    const share = 1 / (commuter.occupancy ?? BASELINE_OCCUPANCY);
    vehiclesBySlot[slotOf(commuter, leg)] += share;
    aloneVehicles += share;
  }
  for (const driver of shared) {
    vehiclesBySlot[slotOf(driver, leg)] += 1;
  }
  const unmatchedIds = new Set(unmatched.map(({ id }) => id));
  const otherModePassengers = population.passengers.filter(
    (passenger) => passenger.isOtherMode === true,
  );
  const otherModeCovered = otherModePassengers.filter(
    ({ id }) => !unmatchedIds.has(id),
  );
  return {
    vehicles: aloneVehicles + shared.length,
    vehiclesBySlot,
    otherModePassengers: otherModePassengers.length,
    otherModeCovered: otherModeCovered.length,
    addedVehicles: shared.filter((driver) => driver.isOtherMode === true)
      .length,
    ...busTimeSaved(otherModeCovered),
  };
}
