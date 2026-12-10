import type { Commuter, Driver } from './population';
import type { RideOffer } from './ride-matcher';
import { unmatchedReasonOf } from './unmatched-reasons';

const PASSENGER: Commuter = {
  id: 'p-1',
  // En la ruta del conductor, a mitad de camino del campus
  origin: { x: 5, y: 0 },
  desiredArrivalMin: 540,
  desiredDepartureMin: 840,
  windowMin: 15,
};

function offerWith({
  free,
  arrivalMin = 540,
}: {
  free: number;
  arrivalMin?: number;
}): RideOffer {
  const driver: Driver = {
    id: 'd-1',
    origin: { x: 10, y: 0 },
    desiredArrivalMin: arrivalMin,
    desiredDepartureMin: 840,
    windowMin: 15,
    seats: 2,
  };
  return {
    driver,
    leg: 'to-campus',
    pickupMode: 'on_route',
    maxDetourM: 2000,
    stops: [],
    free,
    isCancelled: false,
    passengerIds: [],
    pickups: [],
  };
}

describe('unmatchedReasonOf', () => {
  it('blames the seats when a compatible trip was full', () => {
    expect(unmatchedReasonOf(PASSENGER, [offerWith({ free: 0 })])).toBe(
      'no_seats',
    );
  });

  it('blames the time window when the only trip was at another time', () => {
    const late = offerWith({ free: 1, arrivalMin: 720 });

    expect(unmatchedReasonOf(PASSENGER, [late])).toBe('out_of_window');
  });

  it('blames the lack of drivers otherwise', () => {
    expect(unmatchedReasonOf(PASSENGER, [])).toBe('no_driver');
  });
});
