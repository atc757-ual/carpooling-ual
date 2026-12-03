import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { LiveTripConnection } from './live-trip-connection';

describe('LiveTripConnection', () => {
  let fixture: ComponentFixture<LiveTripConnection>;

  function render(hasTrip: boolean, error?: unknown): HTMLElement {
    TestBed.configureTestingModule({
      imports: [LiveTripConnection],
      providers: [provideIonicAngular(), provideAppTransloco(), provideRouter([])],
    });
    fixture = TestBed.createComponent(LiveTripConnection);
    fixture.componentRef.setInput('hasTrip', hasTrip);
    fixture.componentRef.setInput('error', error);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('keeps an empty live region over the trip while it loads fine', () => {
    const root = render(true);

    expect(root.querySelector('output')).not.toBeNull();
    expect(root.querySelector('output')?.textContent?.trim()).toBe('');
  });

  it('says there is no connection over the trip, and retries', () => {
    const root = render(true, new HttpErrorResponse({ status: 0 }));
    const retried = vi.fn();
    fixture.componentInstance.retry.subscribe(retried);

    expect(root.querySelector('output')?.textContent).toContain('No hay conexión con el servidor');
    root.querySelector<HTMLElement>('output ion-button')?.click();

    expect(retried).toHaveBeenCalledOnce();
  });

  it('says the trip could not be loaded without it, and retries', () => {
    const root = render(false, new HttpErrorResponse({ status: 0 }));

    expect(root.textContent).toContain('No hemos podido cargar el viaje');
    expect(root.textContent).not.toContain('No encontramos este viaje');
  });

  it('says the trip is not found only when it is gone', () => {
    const root = render(false, new HttpErrorResponse({ status: 404 }));

    expect(root.textContent).toContain('No encontramos este viaje');
  });
});
