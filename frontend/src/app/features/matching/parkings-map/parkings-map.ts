import { translate, TranslocoPipe } from '@jsverse/transloco';
import { Component, effect, ElementRef, input, OnDestroy, output, viewChild } from '@angular/core';
import type * as Leaflet from 'leaflet';
import { CampusParking } from '../../../core/models/place.model';
import { translateMapAttribution } from '../../../shared/utils/map-attribution.util';
import { zoomControlOptions } from '../../../shared/utils/map-zoom.util';
import { CAMPUS_NAME } from '../campus';

const MAX_ZOOM = 19;
const CONTEXT_ZOOM = 16;
const TILES_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILES_ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
// Las marcas (P1…): un círculo con sitio para el texto
const MARK_SIZE = 32;
// Lo que se puede tocar alrededor de cada marca: 44px, el mínimo táctil del
// móvil (el círculo dibujado sigue siendo de 32)
const HIT_SIZE = 44;

// El mapa del campus con sus parkings: cada uno, un círculo con su marca (P1…,
// sacada del nombre «Parking P1 (Sur)») y el elegido, relleno de azul. Tocar
// uno (o Enter, con el foco en él) lo elige: picked, con su id. Va dentro de
// la hoja de los parkings (ParkingSheet), no en una ventana aparte
@Component({
  selector: 'app-parkings-map',
  imports: [TranslocoPipe],
  templateUrl: './parkings-map.html',
  styleUrl: './parkings-map.scss',
})
export class ParkingsMap implements OnDestroy {
  readonly parkings = input.required<readonly CampusParking[]>();
  readonly selectedId = input('');
  readonly picked = output<string>();

  private readonly mapElement = viewChild.required<ElementRef<HTMLElement>>('map');
  private map: Leaflet.Map | null = null;
  private bounds: Leaflet.LatLngBounds | null = null;
  // Al cambiar el tamaño de la caja (la hoja del móvil aún está subiendo al
  // crearlo), el mapa se recalcula y vuelve a encuadrarlos a todos
  private resizeObserver: ResizeObserver | null = null;

  constructor() {
    effect(() => {
      const element = this.mapElement().nativeElement;
      if (!this.map && this.parkings().length > 0) {
        void this.createMap(element);
      }
    });
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.map?.remove();
  }

  // Leaflet se descarga solo aquí (no va en el paquete inicial). Leaflet 1.9
  // no es ESM: según cómo se empaquete, sus funciones llegan dentro de default
  private async createMap(element: HTMLElement): Promise<void> {
    const leafletModule = (await import('leaflet')) as typeof Leaflet & {
      default?: typeof Leaflet;
    };
    const leaflet = leafletModule.default ?? leafletModule;
    const map = leaflet.map(element, { zoomControl: false });
    this.map = map;
    leaflet.control.zoom(zoomControlOptions()).addTo(map);
    translateMapAttribution(map);
    leaflet.tileLayer(TILES_URL, { maxZoom: MAX_ZOOM, attribution: TILES_ATTRIBUTION }).addTo(map);
    this.bounds = leaflet.latLngBounds(
      this.parkings().map(
        ({
          location: {
            coordinates: [lon, lat],
          },
        }) => [lat, lon],
      ),
    );
    // Leaflet crea las marcas cuando el mapa ya tiene una vista.
    this.fit();
    for (const parking of this.parkings()) {
      const [lon, lat] = parking.location.coordinates;
      const isSelected = parking.id === this.selectedId();
      const title = translate('search.pickParking', { name: `${CAMPUS_NAME} · ${parking.name}` });
      const marker = leaflet
        .marker([lat, lon], {
          title,
          zIndexOffset: isSelected ? 1000 : 0,
          icon: leaflet.divIcon({
            className: isSelected ? 'view-place view-place--highlighted' : 'view-place',
            html: `<span class="view-place__mark" aria-hidden="true">${
              /P\d+/.exec(parking.name)?.[0] ?? parking.name.slice(0, 2)
            }</span>`,
            iconSize: [HIT_SIZE, HIT_SIZE],
            iconAnchor: [HIT_SIZE / 2, HIT_SIZE / 2],
          }),
        })
        .addTo(map)
        .on('click', () => this.picked.emit(parking.id));
      const element = marker.getElement();
      if (element) {
        element.setAttribute('aria-label', title);
        element.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            this.picked.emit(parking.id);
          }
        });
      }
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
        this.fit();
      });
      this.resizeObserver.observe(element);
    }
  }

  private fit(): void {
    if (this.bounds) {
      this.map?.fitBounds(this.bounds, {
        padding: [MARK_SIZE, MARK_SIZE],
        maxZoom: CONTEXT_ZOOM,
      });
    }
  }
}
