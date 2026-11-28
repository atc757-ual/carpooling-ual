import { driversBusyUntil } from './driver-availability';
import { TripTwin } from './trip-twin';

const POSITION_AT = new Date('2026-11-30T07:30:00Z');

function trip(
  id: string,
  overrides: Partial<
    Pick<TripTwin, 'status' | 'driverId' | 'positionAt' | 'remainingMin'>
  > = {},
): TripTwin {
  const twin = new TripTwin(id);
  twin.status = 'in_progress';
  twin.driverId = `d-${id}`;
  twin.positionAt = POSITION_AT;
  twin.remainingMin = 25;
  Object.assign(twin, overrides);
  return twin;
}

describe('driversBusyUntil', () => {
  it('is the last position plus what is left to the destination', () => {
    expect(driversBusyUntil([trip('t1')], new Set(['d-t1']))).toEqual(
      new Map([['d-t1', new Date('2026-11-30T07:55:00Z')]]),
    );
  });

  it('only for the drivers asked, on a trip in progress and with a position', () => {
    const trips = [
      trip('other'),
      trip('published', { status: 'published' }),
      trip('no-position', { positionAt: null }),
      trip('no-estimate', { remainingMin: null }),
      trip('no-driver', { driverId: null }),
    ];

    expect(
      driversBusyUntil(
        trips,
        new Set(['d-published', 'd-no-position', 'd-no-estimate']),
      ),
    ).toEqual(new Map());
  });
});
