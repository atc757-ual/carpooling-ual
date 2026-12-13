import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { provideTestingTransloco } from '../../../../core/i18n/testing-transloco';
import { WelcomeTourService } from '../../../../core/services/ui/welcome-tour.service';
import { HelpTourCard } from './help-tour-card';

describe('HelpTourCard', () => {
  const show = vi.fn().mockResolvedValue(undefined);

  it('opens the welcome tour again', () => {
    TestBed.configureTestingModule({
      imports: [HelpTourCard],
      providers: [
        provideIonicAngular(),
        provideTestingTransloco(),
        { provide: WelcomeTourService, useValue: { show } },
      ],
    });
    const fixture = TestBed.createComponent(HelpTourCard);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h2')?.textContent?.trim()).toBe('¿Primera vez en la app?');
    (element.querySelector('ion-button') as HTMLElement).click();

    expect(show).toHaveBeenCalledTimes(1);
  });
});
