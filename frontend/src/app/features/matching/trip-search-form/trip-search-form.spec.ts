import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { TripSearch } from '../../../core/models/trip-search.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { PlacesService } from '../../../core/services/places/places.service';
import { TripSearchStateService } from '../trip-search-state.service';
import {
  PARKING_P1,
  PARKING_P3,
  PLACES_SERVICE_STUB,
  ROQUETAS,
  stubIntersectionObserver,
} from '../trip-search.testing';
import { earliestTime, getDefaultTime, shiftTime, TripSearchForm } from './trip-search-form';
import { PlatformSettingsService } from '../../../core/services/settings/platform-settings.service';

const SEARCH: TripSearch = {
  place: ROQUETAS,
  parking: PARKING_P3,
  direction: 'from-campus',
  date: '2026-10-28',
  time: '14:00',
  margin: 10,
  seats: 2,
};

// El panel permite pedir hasta `maxSeats` plazas (por defecto 4, para probar el selector)
let maxSeats = 4;
function settingsStub(): Pick<PlatformSettingsService, 'get'> {
  return {
    get: () => Promise.resolve({ multiDayPublishing: false, maxSeatsPerRequest: maxSeats }),
  };
}

describe('TripSearchForm', () => {
  let fixture: ComponentFixture<TripSearchForm>;
  let form: TripSearchForm;
  let navigate: ReturnType<typeof vi.spyOn>;
  let searchState: TripSearchStateService;

  beforeEach(async () => {
    maxSeats = 4;
    sessionStorage.clear();
    stubIntersectionObserver();
    TestBed.configureTestingModule({
      imports: [TripSearchForm],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: PlacesService, useValue: PLACES_SERVICE_STUB },
        { provide: PlatformSettingsService, useValue: settingsStub() },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    searchState = TestBed.inject(TripSearchStateService);
    fixture = TestBed.createComponent(TripSearchForm);
    form = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  // La franja de la ruta, decorativa: el lector de pantalla no la lee; en la
  // ventana de «Editar búsqueda» no sale
  it('shows the route banner unless it is turned off', () => {
    const root = fixture.nativeElement as HTMLElement;
    const banner = root.querySelector('app-route-banner');

    expect(banner?.getAttribute('aria-hidden')).toBe('true');
    expect(banner?.querySelector('svg')).not.toBeNull();

    fixture.componentRef.setInput('showIllustration', false);
    fixture.detectChanges();

    expect(root.querySelector('app-route-banner')).toBeNull();
  });

  // Sin hora: se elige en la ventana del rango (30 min por defecto)
  it('starts without a parking or a time, today with a 30 min range and 1 seat, by default', () => {
    const { place, parking, isToCampus, time, range, seats, date } = form.form.getRawValue();
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');

    expect(place).toBeNull();
    expect(parking).toBe('');
    expect(isToCampus).toBe(true);
    expect(form.timeType()).toBe('arrival');
    expect(time).toBe('');
    expect(range).toBe(30);
    expect(seats).toBe(1);
    expect(date).toBe(`${today.getFullYear()}-${month}-${day}`);
  });

  // Hoy, la rueda no ofrece horas pasadas y una pasada sube a la primera
  // posible; otro día, todas valen
  it('does not keep a past time today, and allows any time another day', () => {
    const minTime = (): string | undefined =>
      (form as unknown as { minTime: () => string | undefined }).minTime();
    const today = form.form.controls.date.value;

    expect(minTime()).toBe(`${today}T${earliestTime(today)}`);
    form.form.controls.time.setValue('00:00');
    TestBed.tick();
    expect(form.form.controls.time.value).toBe(earliestTime(today));

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const nextDay = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    form.form.controls.date.setValue(nextDay);
    form.form.controls.time.setValue('00:00');
    TestBed.tick();
    expect(minTime()).toBeUndefined();
    expect(form.form.controls.time.value).toBe('00:00');
  });

  it('clears the search and what was chosen', () => {
    searchState.set({ ...SEARCH, margin: 15, seats: 3 });
    fixture.detectChanges();

    form.clear();

    const { place, parking, isToCampus, margin, seats } = form.form.getRawValue();
    expect(searchState.search()).toBeNull();
    expect({ place, parking, isToCampus, margin, seats }).toEqual({
      place: null,
      parking: '',
      isToCampus: true,
      margin: 20,
      seats: 1,
    });
  });

  it('uses the user preferred time tolerance if available', () => {
    const auth = TestBed.inject(AuthService);
    vi.spyOn(auth, 'currentUser').mockReturnValue({ timeToleranceMin: 10 } as never);
    const customFixture = TestBed.createComponent(TripSearchForm);
    const customForm = customFixture.componentInstance;
    customFixture.detectChanges();

    expect(customForm.form.getRawValue().margin).toBe(10);
    customForm.clear();
    expect(customForm.form.getRawValue().margin).toBe(10);
  });

  it('falls back to default margin if user tolerance is not in allowed margins', () => {
    const auth = TestBed.inject(AuthService);
    vi.spyOn(auth, 'currentUser').mockReturnValue({ timeToleranceMin: 99 } as never);
    const customFixture = TestBed.createComponent(TripSearchForm);
    const customForm = customFixture.componentInstance;
    customFixture.detectChanges();

    expect(customForm.form.getRawValue().margin).toBe(20);
  });

  it('dynamically syncs margin with user tolerance unless dirty', () => {
    const user = signal<{ timeToleranceMin: number } | null>({ timeToleranceMin: 10 });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TripSearchForm],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: PlacesService, useValue: PLACES_SERVICE_STUB },
        { provide: PlatformSettingsService, useValue: settingsStub() },
        { provide: AuthService, useValue: { currentUser: user.asReadonly() } },
      ],
    });
    const customFixture = TestBed.createComponent(TripSearchForm);
    const customForm = customFixture.componentInstance;
    customFixture.detectChanges();
    expect(customForm.form.controls.margin.value).toBe(10);

    // Profile updates preference to 15
    user.set({ timeToleranceMin: 15 });
    customFixture.detectChanges();
    expect(customForm.form.controls.margin.value).toBe(15);

    // If margin is dirty, it is not overwritten
    customForm.form.controls.margin.markAsDirty();
    user.set({ timeToleranceMin: 5 });
    customFixture.detectChanges();
    expect(customForm.form.controls.margin.value).toBe(15);
  });

  it('takes a new tolerance even with a remembered search, which sets the margin on opening', () => {
    const user = signal<{ timeToleranceMin: number } | null>({ timeToleranceMin: 10 });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TripSearchForm],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: PlacesService, useValue: PLACES_SERVICE_STUB },
        { provide: PlatformSettingsService, useValue: settingsStub() },
        { provide: AuthService, useValue: { currentUser: user.asReadonly() } },
      ],
    });
    TestBed.inject(TripSearchStateService).set(SEARCH);
    const customFixture = TestBed.createComponent(TripSearchForm);
    const customForm = customFixture.componentInstance;
    customFixture.detectChanges();
    expect(customForm.form.controls.margin.value).toBe(SEARCH.margin);

    // Another change of the user (same tolerance) keeps the remembered margin
    user.set({ timeToleranceMin: 10 });
    customFixture.detectChanges();
    expect(customForm.form.controls.margin.value).toBe(SEARCH.margin);

    user.set({ timeToleranceMin: 5 });
    customFixture.detectChanges();
    expect(customForm.form.controls.margin.value).toBe(5);
    TestBed.inject(TripSearchStateService).clear();
  });

  it('says which route fields are missing after trying to search, and only then', async () => {
    const root = fixture.nativeElement as HTMLElement;
    const alert = () => root.querySelector('.search-form__missing');
    fixture.detectChanges();
    expect(alert()).toBeNull();

    await form.handleSubmit();
    fixture.detectChanges();
    expect(alert()?.getAttribute('role')).toBe('alert');
    expect(alert()?.textContent?.trim()).toBe(
      'Falta elegir el origen y el destino. Falta elegir la hora de llegada.',
    );

    form.form.patchValue({ place: ROQUETAS, time: '08:00' });
    fixture.detectChanges();
    expect(alert()?.textContent?.trim()).toBe('Falta elegir el destino.');

    // Al volver, la dirección es el destino y el parking, el origen
    form.form.controls.isToCampus.setValue(false);
    fixture.detectChanges();
    expect(alert()?.textContent?.trim()).toBe('Falta elegir el origen.');

    form.form.patchValue({ parking: 'p1' });
    fixture.detectChanges();
    expect(alert()).toBeNull();
  });

  it('asks for the arrival time going to the campus and the departure time coming back', () => {
    const root = fixture.nativeElement as HTMLElement;
    const label = () => root.querySelector('app-time-range-field .text-label')?.textContent?.trim();
    const impact = () => root.querySelector('.search-form__impact')?.textContent;
    fixture.detectChanges();

    // Sin dirección aún no se muestra la tarjeta de impacto, y el botón está
    // activo: al pulsarlo dice qué falta
    expect(impact()).toBeUndefined();
    expect(root.querySelector('ion-button[type="submit"]')?.hasAttribute('disabled')).toBe(false);

    form.form.patchValue({ place: ROQUETAS, parking: 'p1', time: '08:00' });
    fixture.detectChanges();

    expect(label()).toBe('Hora de llegada');
    // Con dirección y parking, lo que se ahorra (aproximado)
    expect(impact()).toContain('Estimación: compartir coche en este trayecto de');
    expect(impact()).toContain('Fuente: MITECO');

    form.form.controls.isToCampus.setValue(false);
    fixture.detectChanges();

    expect(form.timeType()).toBe('departure');
    expect(label()).toBe('Hora de salida');
  });

  it('asks to choose an address before searching', async () => {
    await form.handleSubmit();
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    const field = (fixture.nativeElement as HTMLElement).querySelector('app-place-field ion-input');
    expect(field?.classList).toContain('ion-invalid');
  });

  it('does not search for more than 4 seats', async () => {
    form.form.patchValue({ place: ROQUETAS, seats: 5 });

    await form.handleSubmit();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('adds and removes seats between 1 and 4 with the stepper', () => {
    const root = fixture.nativeElement as HTMLElement;
    const click = (label: string): void =>
      (root.querySelector(`app-seat-stepper button[aria-label="${label}"]`) as HTMLElement).click();

    click('Una plaza menos');
    expect(form.form.controls.seats.value).toBe(1);

    [1, 2, 3, 4].forEach(() => click('Una plaza más'));
    expect(form.form.controls.seats.value).toBe(4);
  });

  // Una plaza por persona (el ajuste desde el 03/12/2026): sin selector
  describe('with one seat per request', () => {
    beforeEach(async () => {
      maxSeats = 1;
      fixture = TestBed.createComponent(TripSearchForm);
      form = fixture.componentInstance;
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('hides the seats picker and asks for one seat', () => {
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('app-seat-stepper')).toBeNull();
      expect(form.form.controls.seats.value).toBe(1);
    });

    it('brings a remembered search with more seats down to one', () => {
      form.form.controls.seats.setValue(3);
      fixture.detectChanges();

      expect(form.form.controls.seats.value).toBe(1);
    });
  });

  it('keeps the trip to the campus as the search and goes to Tu búsqueda', async () => {
    form.form.patchValue({
      place: ROQUETAS,
      parking: 'p1',
      date: '2026-10-27',
      time: '08:00',
      seats: 2,
    });

    await form.handleSubmit();

    expect(searchState.search()).toEqual({
      place: ROQUETAS,
      parking: PARKING_P1,
      direction: 'to-campus',
      date: '2026-10-27',
      time: '08:00',
      margin: 20,
      range: 30,
      seats: 2,
    });
    expect(navigate).toHaveBeenCalledWith(['/tabs/search/results']);
  });

  it('goes from the campus when the direction is swapped', async () => {
    form.form.patchValue({ place: ROQUETAS, parking: 'p3', time: '14:00' });
    form.form.controls.isToCampus.setValue(false);

    await form.handleSubmit();

    expect(searchState.search()).toEqual(
      expect.objectContaining({ parking: PARKING_P3, direction: 'from-campus' }),
    );
  });

  it('follows the last search, also when it changes elsewhere (Inicio)', () => {
    searchState.set(SEARCH);
    fixture.detectChanges();

    expect(form.form.getRawValue()).toEqual({
      place: ROQUETAS,
      parking: 'p3',
      isToCampus: false,
      date: '2026-10-28',
      time: '14:00',
      margin: 10,
      range: 30,
      seats: 2,
    });
    expect(form.timeType()).toBe('departure');
  });

  it('empties again for a new search', () => {
    searchState.set(SEARCH);
    fixture.detectChanges();

    searchState.clear();
    fixture.detectChanges();

    expect(form.form.controls.place.value).toBeNull();
    expect(form.isToCampus()).toBe(true);
  });
});

describe('earliestTime', () => {
  const now = new Date(2026, 10, 26, 10, 32);

  // Hoy, dentro de media hora (como la hora por defecto)
  it('is half an hour from now, rounded up to 5 minutes, only today', () => {
    expect(earliestTime('2026-11-26', now)).toBe('11:05');
    expect(earliestTime('2026-11-27', now)).toBeNull();
    expect(earliestTime(undefined, now)).toBeNull();
  });
});

describe('getDefaultTime', () => {
  it.each([
    ['10:52', '11:25'],
    ['10:55', '11:25'],
    ['08:00', '08:30'],
    ['23:20', '23:50'],
    ['23:40', '23:55'],
  ])('at %s, proposes %s (half an hour later)', (now, proposed) => {
    const [hours, minutes] = now.split(':').map(Number);

    expect(getDefaultTime(new Date(2026, 9, 27, hours, minutes))).toBe(proposed);
  });

  it('uses another lead when given', () => {
    expect(getDefaultTime(new Date(2026, 9, 27, 10, 52), 60)).toBe('11:55');
  });
});

describe('shiftTime', () => {
  it.each([
    ['08:00', -20, '07:40'],
    ['08:00', 20, '08:20'],
    ['00:10', -20, '23:50'],
    ['23:50', 30, '00:20'],
  ])('moves %s by %i minutes to %s', (time, minutes, shifted) => {
    expect(shiftTime(time, minutes)).toBe(shifted);
  });
});
