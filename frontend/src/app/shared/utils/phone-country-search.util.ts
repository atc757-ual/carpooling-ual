import { PHONE_COUNTRIES, PhoneCountry } from './phone-prefixes';

// Un país de la lista del prefijo con su nombre en el idioma de la app
export interface NamedPhoneCountry extends PhoneCountry {
  readonly name: string;
}

// Los países que empiezan por la misma letra («E»: España, Estados Unidos…)
export interface PhoneCountryGroup {
  readonly initial: string;
  readonly countries: readonly NamedPhoneCountry[];
}

// Sin tildes ni mayúsculas, para que «espana» encuentre «España»
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

// Nombre del país en el idioma indicado (Intl, sin traducirlos a mano)
export function getCountryName(country: string, locale: string): string {
  return new Intl.DisplayNames([locale], { type: 'region' }).of(country.toUpperCase()) ?? country;
}

// Encaja por el nombre (en cualquier parte) o por el prefijo, con o sin «+»
function matchesQuery(country: NamedPhoneCountry, query: string): boolean {
  const digits = query.replace(/^\+/, '');
  if (/^\d+$/.test(digits)) return country.prefix.slice(1).startsWith(digits);
  return normalizeSearchText(country.name).includes(query);
}

// Los países que encajan con lo escrito, por orden alfabético del idioma
export function searchPhoneCountries(text: string, locale: string): NamedPhoneCountry[] {
  const query = normalizeSearchText(text);
  return PHONE_COUNTRIES.map((country) => ({
    ...country,
    name: getCountryName(country.country, locale),
  }))
    .filter((country) => query.length === 0 || matchesQuery(country, query))
    .sort((first, second) => first.name.localeCompare(second.name, locale));
}

// Agrupados por la inicial del nombre, sin tilde («Á» va con la «A»)
export function groupByInitial(countries: readonly NamedPhoneCountry[]): PhoneCountryGroup[] {
  const groups: { initial: string; countries: NamedPhoneCountry[] }[] = [];
  for (const country of countries) {
    const initial = normalizeSearchText(country.name).charAt(0).toUpperCase();
    const last = groups.at(-1);
    if (last?.initial === initial) last.countries.push(country);
    else groups.push({ initial, countries: [country] });
  }
  return groups;
}
