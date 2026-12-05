import {
  getCountryName,
  groupByInitial,
  normalizeSearchText,
  searchPhoneCountries,
} from './phone-country-search.util';
import { PHONE_COUNTRIES } from './phone-prefixes';

describe('phone country search', () => {
  it('ignores accents, case and spaces around', () => {
    expect(normalizeSearchText('  España ')).toBe('espana');
    expect(normalizeSearchText('PERÚ')).toBe('peru');
  });

  it('names each country in the language of the app', () => {
    expect(getCountryName('es', 'es')).toBe('España');
    expect(getCountryName('es', 'en')).toBe('Spain');
    expect(getCountryName('gr', 'en')).toBe('Greece');
  });

  it('lists every country in alphabetical order when nothing is typed', () => {
    const countries = searchPhoneCountries('', 'es');

    expect(countries).toHaveLength(PHONE_COUNTRIES.length);
    const names = countries.map((country) => country.name);
    expect(names).toEqual([...names].sort((first, second) => first.localeCompare(second, 'es')));
  });

  it('finds a country by its name without accents', () => {
    const countries = searchPhoneCountries('espana', 'es');

    expect(countries.map((country) => country.prefix)).toEqual(['+34']);
  });

  it('finds countries by any part of the name', () => {
    const names = searchPhoneCountries('ania', 'es').map((country) => country.name);

    expect(names).toContain('Alemania');
    expect(names).toContain('Rumanía');
  });

  it('finds countries by the start of their code, with or without +', () => {
    expect(searchPhoneCountries('30', 'es').map((country) => country.prefix)).toEqual(['+30']);
    expect(searchPhoneCountries('+35', 'es').map((country) => country.prefix)).toEqual(
      expect.arrayContaining(['+351', '+353', '+358', '+359']),
    );
  });

  it('returns nothing when no country matches', () => {
    expect(searchPhoneCountries('xyz', 'es')).toEqual([]);
  });

  it('groups the countries by the initial of their name, accents aside', () => {
    const groups = groupByInitial([
      { prefix: '+43', country: 'at', name: 'Austria' },
      { prefix: '+213', country: 'dz', name: 'Ástor' },
      { prefix: '+359', country: 'bg', name: 'Bulgaria' },
    ]);

    expect(groups.map((group) => group.initial)).toEqual(['A', 'B']);
    expect(groups[0].countries.map((country) => country.prefix)).toEqual(['+43', '+213']);
  });
});
