import {
  getReferenceAt,
  MatchCandidate,
  MatchCriteria,
  scoreCandidate,
  scoreCandidates,
} from './compatibility';

// Sale a las 07:40 y tarda 30 min: sin desvío llega a las 08:10
const CANDIDATE: MatchCandidate = {
  tripId: 't1',
  departureAt: new Date('2026-10-28T07:40:00Z'),
  durationMin: 30,
  detourMin: 0,
  maxDetourMin: 10,
  availableSeats: 2,
};
const ARRIVE_AT_810: MatchCriteria = {
  desiredAt: new Date('2026-10-28T08:10:00Z'),
  timeReference: 'arrival',
  marginMin: 20,
  seats: 1,
};

function candidate(overrides: Partial<MatchCandidate>): MatchCandidate {
  return { ...CANDIDATE, ...overrides };
}

describe('compatibility', () => {
  it('compares the arrival (with the detour) or the departure', () => {
    const withDetour = candidate({ detourMin: 5 });

    expect(getReferenceAt(withDetour, 'arrival')).toEqual(
      new Date('2026-10-28T08:15:00Z'),
    );
    expect(getReferenceAt(withDetour, 'departure')).toEqual(
      CANDIDATE.departureAt,
    );
  });

  it('gives 1 to a trip with no detour at the exact time', () => {
    expect(scoreCandidate(CANDIDATE, ARRIVE_AT_810)).toMatchObject({
      score: 1,
      timeDifferenceMin: 0,
    });
  });

  it('counts the expected delay in the time fit, without dropping the trip', () => {
    // 10 min de retraso previsto: la mitad del margen (0,6 + 0,4 × 0,5)
    expect(
      scoreCandidate(candidate({ expectedDelayMin: 10 }), ARRIVE_AT_810),
    ).toMatchObject({ score: 0.8, timeDifferenceMin: 0 });
    // Más que el margen: el ajuste de la hora se queda en 0, pero sigue
    expect(
      scoreCandidate(candidate({ expectedDelayMin: 45 }), ARRIVE_AT_810),
    ).toMatchObject({ score: 0.6 });
  });

  it('uses another weight of the detour when the criteria bring one', () => {
    // Sin desvío (1) y 10 min tarde (0,5): 0,6 + 0,2 por defecto; 0,9 + 0,05
    const late = candidate({ departureAt: new Date('2026-10-28T07:50:00Z') });

    expect(scoreCandidate(late, ARRIVE_AT_810)).toMatchObject({ score: 0.8 });
    expect(
      scoreCandidate(late, { ...ARRIVE_AT_810, detourWeight: 0.9 }),
    ).toMatchObject({ score: 0.95 });
  });

  it('weights the detour 60 % and the time 40 %', () => {
    // Mitad del desvío permitido y mitad del margen (10 min tarde)
    const match = scoreCandidate(
      candidate({
        detourMin: 5,
        departureAt: new Date('2026-10-28T07:45:00Z'),
      }),
      ARRIVE_AT_810,
    );

    expect(match).toMatchObject({ score: 0.5, timeDifferenceMin: 10 });
  });

  it.each([
    ['not enough seats', { availableSeats: 1 }, { seats: 2 }],
    ['too much detour', { detourMin: 11 }, {}],
    [
      'outside the margin',
      { departureAt: new Date('2026-10-28T07:00:00Z') },
      {},
    ],
  ])('rejects a trip with %s', (_, trip, criteria) => {
    expect(
      scoreCandidate(candidate(trip), { ...ARRIVE_AT_810, ...criteria }),
    ).toBeNull();
  });

  it('accepts the exact limits', () => {
    const match = scoreCandidate(
      candidate({
        detourMin: 10,
        departureAt: new Date('2026-10-28T07:30:00Z'),
      }),
      ARRIVE_AT_810,
    );

    // Llega a las 08:10 con el desvío máximo: tiempo perfecto, desvío en el límite
    expect(match?.score).toBe(0.4);
  });

  it('allows no detour when the driver accepts none', () => {
    expect(
      scoreCandidate(candidate({ maxDetourMin: 0 }), ARRIVE_AT_810)?.score,
    ).toBe(1);
  });

  describe('with a one-sided window (arrive on time or earlier)', () => {
    const ON_TIME_OR_EARLIER: MatchCriteria = {
      ...ARRIVE_AT_810,
      window: { beforeMin: 30, afterMin: 0 },
    };
    // Llega a las 08:10 más estos minutos (negativo: antes)
    const arrivingBy = (minutes: number) =>
      candidate({
        departureAt: new Date(
          CANDIDATE.departureAt.getTime() + minutes * 60_000,
        ),
      });

    it.each([-30, 0])('accepts a trip %i min off', (minutes) => {
      expect(
        scoreCandidate(arrivingBy(minutes), ON_TIME_OR_EARLIER),
      ).toMatchObject({ timeDifferenceMin: minutes });
    });

    it.each([-31, 1])('rejects a trip %i min off', (minutes) => {
      expect(
        scoreCandidate(arrivingBy(minutes), ON_TIME_OR_EARLIER),
      ).toBeNull();
    });

    it('measures the time fit against the open side', () => {
      // 15 min antes, la mitad del lado abierto: 0,6 + 0,4 × 0,5
      expect(scoreCandidate(arrivingBy(-15), ON_TIME_OR_EARLIER)).toMatchObject(
        { score: 0.8 },
      );
    });

    it('gives no time fit when the expected delay crosses the closed side', () => {
      // A su hora, pero con 5 min de retraso previsto llegaría tarde
      expect(
        scoreCandidate(candidate({ expectedDelayMin: 5 }), ON_TIME_OR_EARLIER),
      ).toMatchObject({ score: 0.6, timeDifferenceMin: 0 });
    });

    it('keeps the symmetric margin without a window', () => {
      expect(scoreCandidate(arrivingBy(1), ARRIVE_AT_810)).not.toBeNull();
      expect(scoreCandidate(arrivingBy(-20), ARRIVE_AT_810)).not.toBeNull();
      expect(scoreCandidate(arrivingBy(-21), ARRIVE_AT_810)).toBeNull();
      // 5 de 20 min de margen: 0,6 + 0,4 × 0,75
      expect(
        scoreCandidate(candidate({ expectedDelayMin: 5 }), ARRIVE_AT_810),
      ).toMatchObject({ score: 0.9 });
    });
  });

  it('sorts by score and then by departure, dropping the rest', () => {
    const late = candidate({
      tripId: 'late',
      departureAt: new Date('2026-10-28T07:50:00Z'),
    });
    const early = candidate({
      tripId: 'early',
      departureAt: new Date('2026-10-28T07:30:00Z'),
    });
    const full = candidate({ tripId: 'full', availableSeats: 0 });

    const ids = scoreCandidates(
      [late, full, early, CANDIDATE],
      ARRIVE_AT_810,
    ).map(({ candidate: { tripId } }) => tripId);

    expect(ids).toEqual(['t1', 'early', 'late']);
  });
});
