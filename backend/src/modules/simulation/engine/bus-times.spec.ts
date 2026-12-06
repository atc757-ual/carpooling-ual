import { BUS_MINUTES, busMinutesOf } from './bus-times';
import { ORIGIN_TOWNS } from './origins';

describe('bus times (Consorcio de Transportes and Surbus)', () => {
  it('gives the minutes of the bus from a town, or null without data', () => {
    expect(busMinutesOf('Roquetas de Mar')).toBe(55);
    // Con trasbordo en la Intermodal: M-213 y L19
    expect(busMinutesOf('Carboneras')).toBe(91);
    expect(busMinutesOf('Tabernas')).toBeNull();
    expect(busMinutesOf(undefined)).toBeNull();
  });

  it('covers exactly the towns of the origin table', () => {
    const towns = ORIGIN_TOWNS.map(({ name }) => name).sort();
    expect(Object.keys(BUS_MINUTES).sort()).toEqual(towns);
  });
});
