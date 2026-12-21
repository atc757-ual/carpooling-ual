import { initAppTranslations } from '../../core/i18n/testing-transloco';
import { getMatchFit, MATCH_FIT_LABELS } from './match-fit';

const SEARCH = { direction: 'to-campus' as const, time: '08:00', margin: 30 };

describe('getMatchFit', () => {
  beforeEach(() => initAppTranslations());

  it('fits well near the asked time with a small detour', () => {
    expect(
      getMatchFit({ arrivalTime: '08:05', departureTime: '07:30', pickupDetourMinutes: 3 }, SEARCH),
    ).toBe('good');
  });

  it('fits fairly in the middle of the margin or with a medium detour', () => {
    expect(
      getMatchFit({ arrivalTime: '08:15', departureTime: '07:40', pickupDetourMinutes: 3 }, SEARCH),
    ).toBe('fair');
    expect(
      getMatchFit({ arrivalTime: '08:00', departureTime: '07:30', pickupDetourMinutes: 8 }, SEARCH),
    ).toBe('fair');
  });

  it('fits tight near the edge of the margin or with a large detour', () => {
    expect(
      getMatchFit({ arrivalTime: '08:25', departureTime: '07:50', pickupDetourMinutes: 0 }, SEARCH),
    ).toBe('tight');
    expect(
      getMatchFit(
        { arrivalTime: '08:00', departureTime: '07:30', pickupDetourMinutes: 12 },
        SEARCH,
      ),
    ).toBe('tight');
  });

  it('says a trip outside the searched range does not fit, whatever its detour', () => {
    const trip = { arrivalTime: '08:00', departureTime: '07:30', pickupDetourMinutes: 0 };
    expect(getMatchFit({ ...trip, minutesOutsideRange: -90 }, SEARCH)).toBe('outside');
    expect(getMatchFit({ ...trip, minutesOutsideRange: 15 }, SEARCH)).toBe('outside');
    expect(getMatchFit({ ...trip, minutesOutsideRange: 0 }, SEARCH)).toBe('good');
    expect(MATCH_FIT_LABELS.outside).toBe('Fuera de tu horario');
  });

  it('compares the departure when coming back from the campus, and a margin of 0', () => {
    const back = { direction: 'from-campus' as const, time: '14:00', margin: 0 };
    expect(
      getMatchFit({ arrivalTime: '14:40', departureTime: '14:00', pickupDetourMinutes: 2 }, back),
    ).toBe('good');
    expect(MATCH_FIT_LABELS.tight).toBe('Encaja justo');
  });

  // Su hora es la salida del viaje que deja: se compara con la salida
  it('compares the departure in a search that comes from a seat', () => {
    const fromSeat = { ...SEARCH, time: '07:30', margin: 20, relocationRequestId: 'r1' };
    const sara = { arrivalTime: '07:55', departureTime: '07:38', pickupDetourMinutes: 2 };

    expect(getMatchFit(sara, fromSeat)).toBe('fair');
    expect(getMatchFit(sara, { ...fromSeat, relocationRequestId: undefined })).toBe('tight');
  });
});
