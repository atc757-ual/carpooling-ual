import { translate } from '@jsverse/transloco';
import type { Control } from 'leaflet';

// Los botones + y − de los mapas, con su nombre en el idioma de la app
// (WCAG 3.1.2): los de Leaflet se llaman «Zoom in» y «Zoom out», en inglés
export function zoomControlOptions(): Control.ZoomOptions {
  return {
    zoomInTitle: translate('common.zoomIn'),
    zoomOutTitle: translate('common.zoomOut'),
  };
}
