import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { CampusParking } from '../../../core/models/place.model';
import { ParkingsMap } from './parkings-map';

const leaflet = vi.hoisted(() => {
  const map = { fitBounds: vi.fn(), invalidateSize: vi.fn(), remove: vi.fn() };
  const marker = {
    addTo: vi.fn().mockReturnThis(),
    on: vi.fn<(event: string, callback: () => void) => void>().mockReturnThis(),
  };
  return {
    instance: map,
    markerInstance: marker,
    map: vi.fn(() => map),
    marker: vi.fn(() => marker),
    divIcon: vi.fn((options: unknown) => options),
    latLngBounds: vi.fn((points: unknown) => points),
    tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
    control: { zoom: vi.fn(() => ({ addTo: vi.fn() })) },
  };
});

vi.mock('leaflet', () => ({ ...leaflet, default: leaflet }));

const PARKINGS: CampusParking[] = [
  { id: 'p1', name: 'Parking P1', location: { type: 'Point', coordinates: [-2.4, 36.83] } },
  { id: 'p3', name: 'Parking P3', location: { type: 'Point', coordinates: [-2.41, 36.84] } },
];

describe('ParkingsMap', () => {
  let fixture: ComponentFixture<ParkingsMap>;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({ imports: [ParkingsMap], providers: [provideAppTransloco()] });
    fixture = TestBed.createComponent(ParkingsMap);
    fixture.componentRef.setInput('parkings', PARKINGS);
    fixture.componentRef.setInput('selectedId', 'p3');
    fixture.detectChanges();
  });

  it('fits all markers, highlights the selection and emits the chosen id', async () => {
    await vi.waitFor(() => expect(leaflet.instance.fitBounds).toHaveBeenCalled());
    expect(leaflet.latLngBounds).toHaveBeenCalledWith([
      [36.83, -2.4],
      [36.84, -2.41],
    ]);
    expect(leaflet.divIcon).toHaveBeenLastCalledWith(
      expect.objectContaining({ className: 'view-place view-place--highlighted', html: 'P3' }),
    );
    const picked = vi.fn();
    fixture.componentInstance.picked.subscribe(picked);
    leaflet.markerInstance.on.mock.calls.at(-1)?.[1]();
    expect(picked).toHaveBeenCalledWith('p3');
    fixture.destroy();
    expect(leaflet.instance.remove).toHaveBeenCalled();
  });
});
