import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import type { Map as LeafletMap } from 'leaflet';
import { provideAppTransloco } from '../../core/i18n/testing-transloco';
import { translateMapAttribution } from './map-attribution.util';

// Lo que usa la función de un mapa de Leaflet: su control de atribución
function mapWith(prefix: string | boolean): { map: LeafletMap; prefixes: string[] } {
  const prefixes: string[] = [];
  const control = {
    options: { prefix },
    setPrefix: (value: string) => prefixes.push(value),
  };
  return { map: { attributionControl: control } as unknown as LeafletMap, prefixes };
}

const LEAFLET_PREFIX =
  '<a href="https://leafletjs.com" title="A JavaScript library for interactive maps">Leaflet</a>';

describe('translateMapAttribution', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideAppTransloco()] });
    TestBed.inject(TranslocoService);
  });

  it('describes the Leaflet link in Spanish', () => {
    const { map, prefixes } = mapWith(LEAFLET_PREFIX);

    translateMapAttribution(map);

    expect(prefixes).toEqual([
      '<a href="https://leafletjs.com" title="Una biblioteca de JavaScript para mapas interactivos">Leaflet</a>',
    ]);
  });

  it('leaves a map without the Leaflet link as it is', () => {
    const { map, prefixes } = mapWith(false);

    translateMapAttribution(map);

    expect(prefixes).toEqual([]);
  });
});
