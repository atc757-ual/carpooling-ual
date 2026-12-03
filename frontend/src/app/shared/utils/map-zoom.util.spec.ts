import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideAppTransloco } from '../../core/i18n/testing-transloco';
import { zoomControlOptions } from './map-zoom.util';

describe('zoomControlOptions', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideAppTransloco()] });
  });

  it('names the zoom buttons in Spanish', () => {
    TestBed.inject(TranslocoService);

    expect(zoomControlOptions()).toEqual({ zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' });
  });

  it('names them in English when the app is in English', () => {
    TestBed.inject(TranslocoService).setActiveLang('en');

    expect(zoomControlOptions()).toEqual({ zoomInTitle: 'Zoom in', zoomOutTitle: 'Zoom out' });
  });
});
