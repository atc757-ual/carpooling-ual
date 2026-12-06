import { BUS_MINUTES, busMinutesOf } from './bus-times';
import { ORIGIN_TOWNS } from './origins';

describe('bus times (Consorcio de Transportes, Área de Almería)', () => {
  it('gives the minutes of the bus from a town, or null without data', () => {
    expect(busMinutesOf('Roquetas de Mar')).toBe(55);
    expect(busMinutesOf('Carboneras')).toBeNull();
    expect(busMinutesOf(undefined)).toBeNull();
  });

  it('only names towns of the origin table', () => {
    const towns = new Set(ORIGIN_TOWNS.map(({ name }) => name));
    for (const town of Object.keys(BUS_MINUTES)) {
      expect(towns.has(town)).toBe(true);
    }
  });
});
