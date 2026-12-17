import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { AdminDailySimulationService } from '../../../../../core/services/admin/admin-daily-simulation.service';
import { HOLIDAY, tripAt } from '../daily.testing';
import { AdminDailyDayPage } from './admin-daily-day.page';

describe('AdminDailyDayPage', () => {
  let fixture: ComponentFixture<AdminDailyDayPage>;
  const service = { day: vi.fn(), trips: vi.fn() };

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminDailyDayPage],
      providers: [
        provideIonicAngular(),
        provideRouter([]),
        { provide: AdminDailySimulationService, useValue: service },
      ],
    });
    fixture = TestBed.createComponent(AdminDailyDayPage);
    fixture.componentRef.setInput('date', '2026-12-08');
    for (let round = 0; round < 3; round++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    service.day.mockResolvedValue(HOLIDAY);
    service.trips.mockResolvedValue({ items: [tripAt('t1')], total: 1 });
  });

  it('shows the day with its date as the subtitle and its detail', async () => {
    const root = await render();

    expect(fixture.componentInstance.title()).toContain('8 de diciembre');
    expect(root.querySelector('app-daily-day-detail')).not.toBeNull();
    expect(service.day).toHaveBeenCalledWith('2026-12-08');
  });

  it('goes back to Día a día when it was opened from a link', async () => {
    await render();
    const navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const event = new Event('click', { cancelable: true });

    await fixture.componentInstance.handleBack(event);

    expect(event.defaultPrevented).toBe(true);
    expect(navigateByUrl).toHaveBeenCalledWith('/admin/simulation/daily');
  });

  it('goes back to the page of the table it came from', async () => {
    await render();
    // Dos navegaciones: la última ya tiene una anterior a la que volver
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    await router.navigateByUrl('/?offset=20');
    const back = vi.spyOn(TestBed.inject(Location), 'back').mockReturnValue(undefined);

    await fixture.componentInstance.handleBack();

    expect(back).toHaveBeenCalled();
  });
});
