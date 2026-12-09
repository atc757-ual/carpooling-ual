import {
  detectPickupDelays,
  driverSpeedKmh,
  estimatePickups,
  FALLBACK_SPEED_KMH,
} from './pickup-delays';
import { TripTwin, type RequestTwinState } from './trip-twin';

const POSITION_AT = new Date('2026-11-30T07:30:00Z');
const MINUTE_MS = 60_000;
// 0,09° de latitud son ~10 km en línea recta (13 km por carretera)
const DRIVER = [-2.4, 36.8] as [number, number];
const FAR_PICKUP = [-2.4, 36.89] as [number, number];

function inProgressTrip(): TripTwin {
  const trip = new TripTwin('t-1');
  trip.status = 'in_progress';
  trip.position = { type: 'Point', coordinates: DRIVER };
  trip.positionAt = POSITION_AT;
  // 20 km en 30 min: 40 km/h, así que los 13 km son ~19,5 min
  trip.remainingKm = 20;
  trip.remainingMin = 30;
  return trip;
}

function addPickup(
  trip: TripTwin,
  requestId: string,
  overrides: Partial<RequestTwinState> = {},
): void {
  trip.requests.set(requestId, {
    passengerId: `p-${requestId}`,
    seats: 1,
    status: 'accepted',
    isBoarded: false,
    pickupPoint: { type: 'Point', coordinates: FAR_PICKUP },
    stopId: null,
    pickupAt: new Date(POSITION_AT.getTime() + 12 * MINUTE_MS),
    ...overrides,
  });
}

describe('detectPickupDelays', () => {
  it('flags the passengers who will wait more than the threshold', () => {
    const trip = inProgressTrip();
    addPickup(trip, 'r-1');

    const [delay, ...others] = detectPickupDelays(trip, 5);

    expect(others).toEqual([]);
    expect(delay).toMatchObject({
      requestId: 'r-1',
      passengerId: 'p-r-1',
      delayMin: 8,
    });
    // Llega ~19,5 min después de la posición (a las 7:49:30)
    const minutesAfter =
      (delay.estimatedAt.getTime() - POSITION_AT.getTime()) / MINUTE_MS;
    expect(minutesAfter).toBeCloseTo(19.5, 0);
  });

  it('does not flag a delay within the threshold', () => {
    const trip = inProgressTrip();
    addPickup(trip, 'r-1');

    expect(detectPickupDelays(trip, 8)).toEqual([]);
  });

  it('skips who already boarded, cancelled seats and pickups without a point or time', () => {
    const trip = inProgressTrip();
    addPickup(trip, 'boarded', { isBoarded: true });
    addPickup(trip, 'cancelled', { status: 'cancelled' });
    addPickup(trip, 'no-point', { pickupPoint: null });
    addPickup(trip, 'no-time', { pickupAt: null });
    addPickup(trip, 'no-passenger', { passengerId: null });

    expect(detectPickupDelays(trip, 0)).toEqual([]);
  });

  it.each(['published', 'confirmed', 'finished'] as const)(
    'only watches trips in progress (not %s)',
    (status) => {
      const trip = inProgressTrip();
      trip.status = status;
      addPickup(trip, 'r-1');

      expect(detectPickupDelays(trip, 0)).toEqual([]);
    },
  );

  it('needs the driver position', () => {
    const trip = inProgressTrip();
    trip.position = null;
    addPickup(trip, 'r-1');

    expect(detectPickupDelays(trip, 0)).toEqual([]);
  });
});

describe('estimatePickups', () => {
  it('estimates every pickup left, also the ones on time', () => {
    const trip = inProgressTrip();
    addPickup(trip, 'r-1');
    addPickup(trip, 'r-2', {
      pickupAt: new Date(POSITION_AT.getTime() + 25 * MINUTE_MS),
    });

    const estimates = estimatePickups(trip);

    expect(
      estimates.map(({ requestId, delayMin }) => [requestId, delayMin]),
    ).toEqual([
      ['r-1', 8],
      ['r-2', -5],
    ]);
    expect(estimates[1].pickupAt).toEqual(
      new Date(POSITION_AT.getTime() + 25 * MINUTE_MS),
    );
  });

  it('estimates nothing for a trip that is not in progress', () => {
    const trip = inProgressTrip();
    trip.status = 'confirmed';
    addPickup(trip, 'r-1');

    expect(estimatePickups(trip)).toEqual([]);
  });
});

describe('driverSpeedKmh', () => {
  it('takes the speed of what OSRM computed to the destination', () => {
    expect(driverSpeedKmh(inProgressTrip())).toBe(40);
  });

  it.each([
    [null, 30],
    [20, null],
    [20, 0],
  ])(
    'falls back to the city average without a usable estimate (%s km, %s min)',
    (km, min) => {
      const trip = inProgressTrip();
      trip.remainingKm = km;
      trip.remainingMin = min;

      expect(driverSpeedKmh(trip)).toBe(FALLBACK_SPEED_KMH);
    },
  );

  it.each([
    [0.1, 5, 10],
    [100, 30, 90],
  ])(
    'keeps the speed believable (%s km in %s min → %s km/h)',
    (km, min, expected) => {
      const trip = inProgressTrip();
      trip.remainingKm = km;
      trip.remainingMin = min;

      expect(driverSpeedKmh(trip)).toBe(expected);
    },
  );
});
