import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { ApiError, NETWORK_ERROR } from '../../../core/models/api-error.model';
import { Place } from '../../../core/models/place.model';
import { LocationConsentService } from '../../../core/services/location/location-consent.service';
import { LocationError, LocationService } from '../../../core/services/location/location.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { LegalDocumentsService } from '../../../core/services/users/legal-documents.service';
import { LocationModal } from './location-modal';

const PLACE: Place = {
  id: 'b1',
  name: 'Calle Lachambre, 4',
  locality: 'Almería',
  municipality: 'Almería',
  location: { type: 'Point', coordinates: [-2.46381, 36.8381] },
  isCovered: true,
};

describe('LocationModal', () => {
  let fixture: ComponentFixture<LocationModal>;
  let modal: LocationModal;
  const location = { getCurrentPoint: vi.fn(), checkPermission: vi.fn() };
  const consent = { set: vi.fn(), isOutdated: vi.fn() };
  const places = { reverse: vi.fn() };
  const modalController = { dismiss: vi.fn(), create: vi.fn() };
  const legalDocuments = {
    getCurrent: vi.fn().mockResolvedValue({
      type: 'location',
      version: '1.0',
      content: '<p>Para rellenar de dónde sales.</p>',
      summary: null,
      publishedAt: null,
    }),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    location.checkPermission.mockResolvedValue('prompt');
    consent.isOutdated.mockResolvedValue(false);
    TestBed.configureTestingModule({
      imports: [LocationModal],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        { provide: LocationService, useValue: location },
        { provide: LocationConsentService, useValue: consent },
        { provide: PlacesService, useValue: places },
        { provide: ModalController, useValue: modalController },
        { provide: LegalDocumentsService, useValue: legalDocuments },
      ],
    });
    fixture = TestBed.createComponent(LocationModal);
    modal = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  // Otra ventana, con el permiso ya dado o denegado
  async function reopenWith(permission: 'granted' | 'denied' | 'revoked'): Promise<void> {
    location.checkPermission.mockResolvedValue(permission);
    fixture = TestBed.createComponent(LocationModal);
    modal = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';

  it('explains what the location is for before asking for it', () => {
    expect(text()).toContain('no guardamos tu posición');
    expect(text()).toContain('Continuar');
    expect(location.getCurrentPoint).not.toHaveBeenCalled();
  });

  it('says the text changed and opens it from the explanation', async () => {
    consent.isOutdated.mockResolvedValue(true);
    modalController.create.mockResolvedValue({ present: vi.fn().mockResolvedValue(undefined) });
    fixture = TestBed.createComponent(LocationModal);
    modal = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text()).toContain('Hemos actualizado cómo usamos tu ubicación');
    expect(text()).toContain('Cómo usamos tu ubicación');
  });

  // Sin abrir otra ventana encima: el texto en la misma, con la flecha
  it('shows the terms in the same window and goes back to the explanation', async () => {
    modal.handleReadTerms();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(text()).toContain('Para rellenar de dónde sales.');
    });

    expect(modal.title).toBe('Uso de la ubicación');
    expect(modalController.create).not.toHaveBeenCalled();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.modal-back-button')).not.toBeNull();
    // Dentro de otra ventana: sin ✕, solo la flecha y «Entendido»
    expect(root.querySelector('.modal-close-button')).toBeNull();
    // «Entendido» vuelve a la explicación, como la flecha
    const understood = [...root.querySelectorAll('form')].find((form) =>
      form.textContent?.includes('Entendido'),
    );
    understood?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(modal.title).toBe('Usar mi ubicación');
    expect(root.querySelector('.modal-back-button')).toBeNull();
    expect(text()).toContain('no guardamos tu posición');
  });

  it('asks for the location and returns its point', async () => {
    location.getCurrentPoint.mockResolvedValue([-2.4637, 36.8381]);

    await modal.handleLocate();

    expect(modalController.dismiss).toHaveBeenCalledWith([-2.4637, 36.8381], 'located');
    expect(places.reverse).not.toHaveBeenCalled();
  });

  // Otra ventana, para ajustar en el mapa la dirección de ese punto
  async function openToAdjust(point: [number, number]): Promise<void> {
    fixture = TestBed.createComponent(LocationModal);
    modal = fixture.componentInstance;
    modal.adjustPoint = point;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('adjusts the point on the map and returns its address', async () => {
    places.reverse.mockResolvedValue(PLACE);

    await openToAdjust([-2.4637, 36.8381]);

    expect(modal.title).toBe('Ajustar en el mapa');
    expect(places.reverse).toHaveBeenCalledWith([-2.4637, 36.8381]);
    expect(text()).toContain('Calle Lachambre, 4');
    await modal.handleUse();
    expect(modalController.dismiss).toHaveBeenCalledWith(PLACE, 'select');
  });

  it('keeps centering available after a temporary location error', async () => {
    location.getCurrentPoint.mockRejectedValueOnce(new LocationError('unavailable'));
    modal.canCenterOnUser.set(true);

    await modal.handleCenterOnUser();

    expect(modal.canCenterOnUser()).toBe(true);
    expect(modal.addressError()).toBeTruthy();
    expect(modal.isCentering()).toBe(false);
  });

  it('hides centering when permission has been revoked', async () => {
    location.getCurrentPoint.mockRejectedValueOnce(new LocationError('revoked'));
    modal.canCenterOnUser.set(true);

    await modal.handleCenterOnUser();

    expect(modal.canCenterOnUser()).toBe(false);
    expect(modal.addressError()).toBeTruthy();
  });

  it('picks a point on the map without looking for its address', async () => {
    fixture = TestBed.createComponent(LocationModal);
    modal = fixture.componentInstance;
    Object.assign(modal, { adjustPoint: [-2.4045, 36.8322], pickPoint: true });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(modal.title).toBe('Elegir el punto');
    await modal.movePin([-2.405, 36.83]);
    await modal.handleUse();

    expect(places.reverse).not.toHaveBeenCalled();
    expect(modalController.dismiss).toHaveBeenCalledWith([-2.405, 36.83], 'picked');
  });

  it('opened from another window to pick a point, it has Cancel instead of the close button', async () => {
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.modal-close-button')).not.toBeNull();
    fixture = TestBed.createComponent(LocationModal);
    modal = fixture.componentInstance;
    Object.assign(modal, { adjustPoint: [-2.4045, 36.8322], pickPoint: true });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const pickRoot = fixture.nativeElement as HTMLElement;

    expect(pickRoot.querySelector('.modal-close-button')).toBeNull();
    pickRoot
      .querySelector('.location__cancel')
      ?.closest('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));

    expect(modalController.dismiss).toHaveBeenCalledWith(null, 'cancel');
  });

  it('does not return an address out of the area', async () => {
    places.reverse.mockResolvedValue({ ...PLACE, municipality: 'Vera', isCovered: false });

    await openToAdjust([-1.86, 37.24]);

    expect(text()).toContain('Aún no llegamos a Vera');
    await modal.handleUse();
    expect(modalController.dismiss).not.toHaveBeenCalled();
  });

  it('moves the pin and looks for the new address', async () => {
    places.reverse
      .mockRejectedValueOnce(new ApiError('PLACE_NOT_FOUND', 404))
      .mockResolvedValueOnce(PLACE);

    await modal.movePin([-2.5, 36.9]);
    expect(modal.addressError()).toContain('No encontramos una dirección aquí');

    await modal.movePin([-2.46, 36.84]);
    expect(modal.place()).toEqual(PLACE);
    expect(modal.addressError()).toBeNull();
  });

  it('goes straight to the location when the permission was given before', async () => {
    location.getCurrentPoint.mockResolvedValue([-2.4637, 36.8381]);

    await reopenWith('granted');

    expect(modalController.dismiss).toHaveBeenCalledWith([-2.4637, 36.8381], 'located');
  });

  it('says how to give the permission when it was denied before', async () => {
    await reopenWith('denied');

    expect(modal.step()).toBe('denied');
    expect(location.getCurrentPoint).not.toHaveBeenCalled();
  });

  it('records the consent from the explanation before looking for the location', async () => {
    consent.set.mockResolvedValue({});
    location.getCurrentPoint.mockResolvedValue([-2.4637, 36.8381]);

    await modal.handleShare();

    expect(consent.set).toHaveBeenCalledWith('granted', 'location_prompt');
    expect(modalController.dismiss).toHaveBeenCalledWith([-2.4637, 36.8381], 'located');
  });

  it('offers to share it again when the user stopped sharing it', async () => {
    await reopenWith('revoked');

    expect(modal.step()).toBe('revoked');
    expect(text()).toContain('Has dejado de compartir tu ubicación');
    expect(text()).toContain('Cómo usamos tu ubicación');
    expect(location.getCurrentPoint).not.toHaveBeenCalled();
  });

  it('does not look for the location when the consent cannot be recorded', async () => {
    consent.set.mockRejectedValue(new ApiError(NETWORK_ERROR, 0));

    await modal.handleShare();

    expect(modal.step()).toBe('unavailable');
    expect(location.getCurrentPoint).not.toHaveBeenCalled();
  });

  it('tells a missing permission from a location that does not come', async () => {
    location.getCurrentPoint.mockRejectedValueOnce(new LocationError('denied'));
    await modal.handleLocate();
    expect(modal.step()).toBe('denied');

    location.getCurrentPoint.mockRejectedValueOnce(new LocationError('unavailable'));
    await modal.handleLocate();
    expect(modal.step()).toBe('unavailable');
  });
});
