import { type Leg, type RideOffer, routeOf } from './ride-matcher';

// Un viaje simulado tal como lo guarda la simulación diaria
// (daily_simulation_trips). Conductor y pasajeros son agentes del motor
export interface SimulatedTripRecord {
  driverAgentId: string;
  passengerAgentIds: string[];
  originTown: string;
  leg: Leg;
  plannedDepartureMin: number;
  plannedArrivalMin: number;
  delayMin: number;
  detourMin: number;
  offeredSeats: number;
  occupiedSeats: number;
  outcome: 'full' | 'partial' | 'empty' | 'cancelled';
}

const LAST_MINUTE = 24 * 60 - 1;
const UNKNOWN_TOWN = 'unknown';

function clampMinute(minute: number): number {
  return Math.min(LAST_MINUTE, Math.max(0, Math.round(minute)));
}

function outcomeOf(offer: RideOffer): SimulatedTripRecord['outcome'] {
  if (offer.isCancelled) return 'cancelled';
  if (offer.passengerIds.length === 0) return 'empty';
  return offer.free === 0 ? 'full' : 'partial';
}

// A la ida cuenta la hora de llegada al campus; a la vuelta, la de salida
function plannedTimesOf(offer: RideOffer, durationMin: number) {
  const { driver, leg } = offer;
  if (leg === 'to-campus') {
    return {
      plannedDepartureMin: clampMinute(driver.desiredArrivalMin - durationMin),
      plannedArrivalMin: clampMinute(driver.desiredArrivalMin),
    };
  }
  return {
    plannedDepartureMin: clampMinute(driver.desiredDepartureMin),
    plannedArrivalMin: clampMinute(driver.desiredDepartureMin + durationMin),
  };
}

// El registro de los viajes de un tramo, sin los de la copia del gemelo vivo
// (no los simula la réplica)
export function tripRecordsOf(
  offers: readonly RideOffer[],
  {
    copiedIds,
    delayByDriverId,
  }: {
    copiedIds: ReadonlySet<string>;
    delayByDriverId: ReadonlyMap<string, number>;
  },
): SimulatedTripRecord[] {
  return offers
    .filter((offer) => !copiedIds.has(offer.driver.id))
    .map((offer) => {
      const { driver } = offer;
      const { durationMin, detourMin } = routeOf(offer);
      return {
        driverAgentId: driver.id,
        passengerAgentIds: [...offer.passengerIds],
        originTown: driver.originTown ?? UNKNOWN_TOWN,
        leg: offer.leg,
        ...plannedTimesOf(offer, durationMin),
        delayMin: delayByDriverId.get(driver.id) ?? 0,
        detourMin: Math.round(detourMin),
        offeredSeats: driver.seats,
        occupiedSeats: offer.passengerIds.length,
        outcome: outcomeOf(offer),
      };
    });
}
