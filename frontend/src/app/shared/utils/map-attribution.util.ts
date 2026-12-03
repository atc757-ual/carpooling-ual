import { translate } from '@jsverse/transloco';
import type { Map as LeafletMap } from 'leaflet';

// El enlace «Leaflet» de la esquina del mapa, con su descripción en el idioma
// de la app (WCAG 3.1.2): la de Leaflet es «A JavaScript library for
// interactive maps», en inglés, y el lector la lee al llegar al enlace
export function translateMapAttribution(map: LeafletMap): void {
  const control = map.attributionControl;
  const prefix = control?.options.prefix;
  if (typeof prefix !== 'string') {
    return;
  }
  const title = translate('common.leafletTitle').replaceAll('"', '&quot;');
  control.setPrefix(prefix.replace(/title="[^"]*"/, `title="${title}"`));
}
