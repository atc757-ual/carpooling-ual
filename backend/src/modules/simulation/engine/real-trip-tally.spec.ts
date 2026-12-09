import { realTripMetricsOf, realTripTallyOf } from './real-trip-tally';
import type { RideOffer } from './ride-matcher';

function offer({
  twinTripId,
  passengerIds = [],
  isCancelled = false,
}: {
  twinTripId?: string;
  passengerIds?: string[];
  isCancelled?: boolean;
}): RideOffer {
  return {
    driver: {
      id: twinTripId ?? 'generado',
      origin: { x: 10, y: 0 },
      desiredArrivalMin: 540,
      desiredDepartureMin: 840,
      windowMin: 15,
      seats: 3,
      twinTripId,
    },
    leg: 'to-campus',
    pickupMode: 'on_route',
    maxDetourM: 2000,
    stops: [],
    free: 3 - passengerIds.length,
    isCancelled,
    passengerIds,
    pickups: [],
  };
}

describe('real trip tally', () => {
  it('counts only the real trips of the copy, and only the ones that go', () => {
    const tally = realTripTallyOf([
      offer({ passengerIds: ['p-1', 'p-2'] }),
      offer({ twinTripId: 'viaje-1', passengerIds: ['p-3', 'p-4'] }),
      offer({ twinTripId: 'viaje-2' }),
      // Cancelado (S5): sus pasajeros buscan otro viaje
      offer({
        twinTripId: 'viaje-3',
        passengerIds: ['p-5'],
        isCancelled: true,
      }),
    ]);

    expect(tally).toEqual({ realOffered: 3, realUsed: 1, realCovered: 2 });
  });

  it('gives the share of the covered passengers that real trips carry', () => {
    const tally = { realOffered: 3, realUsed: 1, realCovered: 2 };

    expect(realTripMetricsOf(tally, 6)).toEqual({
      offeredTrips: 3,
      usedTrips: 1,
      coveredTrips: 2,
      coveredSharePct: 33.33,
    });
    expect(realTripMetricsOf(tally, 0).coveredSharePct).toBe(0);
  });
});
