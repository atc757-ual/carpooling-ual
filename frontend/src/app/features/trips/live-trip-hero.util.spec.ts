import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { provideTestingTransloco } from '../../core/i18n/testing-transloco';
import {
  LiveTripHero,
  etaTag,
  headingTo,
  isArriving,
  journeyStages,
  liveEtaText,
  stageIndex,
} from './live-trip-hero.util';
import { translateEs } from '../../core/i18n/testing-translate';

const PASSENGER_KEYS = {
  keys: { pickup: 'live.hero.arrivesIn', stale: 'live.hero.noPosition' },
  translate: translateEs,
};

describe('live trip hero', () => {
  it('marks the stages done up to the current one', () => {
    expect(stageIndex(true, false)).toBe(0);
    expect(stageIndex(false, false)).toBe(1);
    expect(stageIndex(false, true)).toBe(2);
    expect(journeyStages(['A', 'B', 'C'], 1)).toEqual([
      { label: 'A', state: 'done' },
      { label: 'B', state: 'current' },
      { label: 'C', state: 'upcoming' },
    ]);
  });

  it('is arriving within 300 m, and not without a position', () => {
    expect(isArriving(250)).toBe(true);
    expect(isArriving(301)).toBe(false);
    expect(isArriving(null)).toBe(false);
  });

  it('heads to the campus or home, and arrives only at the campus', () => {
    expect(translateEs(headingTo(true, false))).toBe('Rumbo al campus');
    expect(translateEs(headingTo(true, true))).toBe('Llegando al campus');
    expect(translateEs(headingTo(false, true))).toBe('Rumbo a casa');
  });

  it('says the minutes in words, and «Llegando» with one or less', () => {
    expect(etaTag(9.6, 'live.hero.atDestinationIn', translateEs)).toBe('En destino en 10 min');
    expect(etaTag(1, 'live.hero.arrivesIn', translateEs)).toBe('Llegando');
    expect(liveEtaText(null, true, PASSENGER_KEYS)).toBeNull();
    expect(
      liveEtaText(
        {
          pickupMinutes: 4,
          destinationMinutes: 10,
          destinationMeters: 1000,
          isTogether: false,
          isStale: true,
        },
        true,
        PASSENGER_KEYS,
      ),
    ).toBe('Sin posición');
    expect(
      liveEtaText(
        {
          pickupMinutes: 4,
          destinationMinutes: 10,
          destinationMeters: 1000,
          isTogether: false,
          isStale: false,
        },
        true,
        PASSENGER_KEYS,
      ),
    ).toBe('Llega en 4 min');
    expect(
      liveEtaText(
        {
          pickupMinutes: null,
          destinationMinutes: 8,
          destinationMeters: 1000,
          isTogether: false,
          isStale: false,
        },
        false,
        PASSENGER_KEYS,
      ),
    ).toBe('En destino en 8 min');
  });

  // Una sola región viva: el rumbo y el tiempo, no la tarjeta entera (antes,
  // cada cambio se oía dos veces y con todas las etapas; WCAG 4.1.3)
  it('announces only the heading and the time of the card', () => {
    TestBed.configureTestingModule({
      imports: [LiveTripHero],
      providers: [provideIonicAngular(), provideTestingTransloco()],
    });
    const fixture = TestBed.createComponent(LiveTripHero);
    fixture.componentRef.setInput('title', 'Esperando a Lucía');
    fixture.componentRef.setInput('eta', '11 min');
    fixture.componentRef.setInput('icon', 'pin');
    fixture.componentRef.setInput('place', 'Parking P2 (Sur)');
    fixture.componentRef.setInput(
      'stages',
      journeyStages(['Recogida', 'En el coche', 'Llegada'], 0),
    );
    fixture.detectChanges();

    const regions = (fixture.nativeElement as HTMLElement).querySelectorAll('[aria-live]');
    expect(regions).toHaveLength(1);
    expect(regions[0].textContent).toContain('Esperando a Lucía');
    expect(regions[0].textContent).toContain('11 min');
    expect(regions[0].textContent).not.toContain('En el coche');
  });
});
