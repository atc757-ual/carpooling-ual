import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { occupiedSeats, routeEnds } from './my-trips-summary';

describe('my trips summary', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideAppTransloco()] });
    TestBed.inject(TranslocoService);
  });

  it('names the route ends, with placeholders when the names are missing', () => {
    expect(routeEnds({ originName: 'Roquetas de Mar', destinationName: 'Campus UAL' })).toEqual({
      origin: 'Roquetas de Mar',
      destination: 'Campus UAL',
    });
    expect(routeEnds({ originName: null, destinationName: null })).toEqual({
      origin: 'Origen',
      destination: 'Destino',
    });
  });

  it('translates the placeholders to the active language', () => {
    TestBed.inject(TranslocoService).setActiveLang('en');

    expect(routeEnds({ originName: null, destinationName: null })).toEqual({
      origin: 'Origin',
      destination: 'Destination',
    });
  });

  it('counts the seats taken in a trip', () => {
    expect(occupiedSeats({ offeredSeats: 3, availableSeats: 1 })).toBe(2);
  });
});
