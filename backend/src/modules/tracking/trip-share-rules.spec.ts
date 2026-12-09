import {
  estimateSharedArrival,
  generateShareToken,
  hashShareToken,
  isSharedTripVisible,
  isWellFormedShareToken,
  toSharedPassengerState,
} from './trip-share-rules';

const NOW = new Date('2026-11-14T10:00:00Z');

describe('trip share rules', () => {
  it('generates different well-formed tokens', () => {
    const [first, second] = [generateShareToken(), generateShareToken()];

    expect(isWellFormedShareToken(first)).toBe(true);
    expect(first).not.toBe(second);
  });

  it('rejects malformed tokens', () => {
    expect(isWellFormedShareToken('abc')).toBe(false);
    expect(isWellFormedShareToken(`${'a'.repeat(42)}/`)).toBe(false);
  });

  it('hashes the token with SHA-256 in hex', () => {
    expect(hashShareToken('token')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashShareToken('token')).toBe(hashShareToken('token'));
  });

  describe('isSharedTripVisible', () => {
    const accepted = { status: 'accepted' as const };
    const completed = { status: 'completed' as const };
    const cancelled = { status: 'cancelled' as const };

    it.each([
      ['confirmed', accepted, true],
      ['in_progress', accepted, true],
      ['in_progress', completed, false],
      ['confirmed', cancelled, false],
      ['finished', accepted, false],
      ['finished', completed, false],
      ['cancelled', cancelled, false],
      ['published', cancelled, false],
      ['expired', accepted, false],
    ] as const)(
      '%s trip with a %o request: %s',
      (status, request, expected) => {
        expect(isSharedTripVisible({ status }, request)).toBe(expected);
      },
    );

    it('hides it without a request', () => {
      expect(isSharedTripVisible({ status: 'confirmed' }, null)).toBe(false);
    });
  });

  it.each([
    [null, 'waiting'],
    [new Date('2026-11-14T10:00:00Z'), 'on_board'],
  ] as const)('boarded %s: %s', (boardedAt, expected) => {
    expect(toSharedPassengerState(boardedAt)).toBe(expected);
  });

  describe('estimateSharedArrival', () => {
    const trip = {
      departureAt: new Date('2026-11-14T10:30:00Z'),
      startedAt: null,
    };

    it('uses the position when there is one', () => {
      const position = { recordedAt: NOW, remainingMin: 5 };

      expect(estimateSharedArrival(trip, position, 20)).toEqual(
        new Date('2026-11-14T10:05:00Z'),
      );
    });

    it('uses the start (or the departure) and the route otherwise', () => {
      expect(estimateSharedArrival(trip, null, 20)).toEqual(
        new Date('2026-11-14T10:50:00Z'),
      );
      expect(
        estimateSharedArrival({ ...trip, startedAt: NOW }, null, 20),
      ).toEqual(new Date('2026-11-14T10:20:00Z'));
    });

    it('is unknown without a route', () => {
      expect(estimateSharedArrival(trip, null, null)).toBeNull();
    });
  });
});
