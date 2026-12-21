import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { CampusParking } from '../../../core/models/place.model';
import { ParkingsMap } from '../parkings-map/parkings-map';
import { ParkingSheet } from './parking-sheet';

@Component({ selector: 'app-parkings-map', template: '' })
class FakeMap {
  @Input() parkings: readonly CampusParking[] = [];
  @Input() selectedId = '';
  @Output() picked = new EventEmitter<string>();
}

const PARKINGS: CampusParking[] = [
  { id: 'p1', name: 'Parking P1', location: { type: 'Point', coordinates: [-2.4, 36.83] } },
  { id: 'p3', name: 'Parking P3', location: { type: 'Point', coordinates: [-2.41, 36.84] } },
];

describe('ParkingSheet', () => {
  let fixture: ComponentFixture<ParkingSheet>;
  const dismiss = vi.fn().mockResolvedValue(true);

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [ParkingSheet],
      providers: [
        provideIonicAngular(),
        provideAppTransloco(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    TestBed.overrideComponent(ParkingSheet, {
      remove: { imports: [ParkingsMap] },
      add: { imports: [FakeMap] },
    });
    fixture = TestBed.createComponent(ParkingSheet);
    fixture.componentRef.setInput('parkings', PARKINGS);
    fixture.componentRef.setInput('selectedId', 'p3');
    fixture.detectChanges();
  });

  it('marks the selected parking and returns the chosen id', () => {
    const root = fixture.nativeElement as HTMLElement;
    const selected = root.querySelector<HTMLButtonElement>('[aria-current="true"]');
    expect(selected?.textContent).toContain('Parking P3');
    selected?.click();
    expect(dismiss).toHaveBeenCalledWith('p3', 'select');
  });

  it('returns from the map to the list and clears the selection', async () => {
    const sheet = fixture.componentInstance;
    sheet.handleShowMap();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-parkings-map')).not.toBeNull();
    await sheet.handleClose();
    expect(sheet.isOnMap()).toBe(false);
    await sheet.handleClear();
    expect(dismiss).toHaveBeenCalledWith(null, 'clear');
  });

  it('closes the map directly when opened from the desktop dropdown', async () => {
    fixture.componentRef.setInput('startOnMap', true);
    fixture.detectChanges();
    expect(fixture.componentInstance.canGoBack()).toBe(false);
    await fixture.componentInstance.handleClose();
    expect(dismiss).toHaveBeenCalledWith(null, 'cancel');
  });
});
