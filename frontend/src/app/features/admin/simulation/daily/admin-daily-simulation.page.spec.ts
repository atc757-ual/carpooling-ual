import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { AdminDailySimulationService } from '../../../../core/services/admin/admin-daily-simulation.service';
import { AdminSettingsService } from '../../../../core/services/admin/admin-settings.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { AdminDailySimulationPage } from './admin-daily-simulation.page';
import { dayOn, HOLIDAY, RAINY_DAY } from './daily.testing';

describe('AdminDailySimulationPage', () => {
  let fixture: ComponentFixture<AdminDailySimulationPage>;
  const service = { days: vi.fn(), day: vi.fn(), trips: vi.fn(), clear: vi.fn() };
  const settings = { get: vi.fn() };
  const ask = vi.fn();

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminDailySimulationPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: AdminDailySimulationService, useValue: service },
        { provide: AdminSettingsService, useValue: settings },
        { provide: ConfirmService, useValue: { ask } },
      ],
    });
    fixture = TestBed.createComponent(AdminDailySimulationPage);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    for (let round = 0; round < 4; round++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    service.days.mockResolvedValue({
      items: [RAINY_DAY, HOLIDAY, dayOn('2026-12-07')],
      total: 3,
    });
    service.day.mockResolvedValue(RAINY_DAY);
    service.trips.mockResolvedValue({ items: [], total: 0 });
    service.clear.mockResolvedValue(undefined);
    settings.get.mockResolvedValue({ dailySimulation: true, dailySimulationScenario: 'S1' });
  });

  it('always says that the activity is synthetic', async () => {
    const element = await render();

    expect(element.querySelector('.notice--warning')?.textContent).toContain(
      'Actividad sintética: no son datos de uso real',
    );
  });

  it('shows the status, the series and every day with its reason', async () => {
    const element = await render();

    const text = element.textContent ?? '';
    expect(text).toContain('Encendida');
    expect(text).toContain('S1 frente a S0');
    expect(text).toContain('2 días simulados');
    expect(text).toContain('1 sin tiempo');
    expect(element.querySelector('app-daily-chart')).not.toBeNull();
    expect(element.querySelectorAll('tbody tr').length).toBeGreaterThanOrEqual(3);
    expect(text).toContain('Festivo (Inmaculada Concepción)');
    expect(text).toContain('Vacío');
  });

  it('opens a day on its own page', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    await fixture.componentInstance.handleSelect(HOLIDAY);

    expect(navigate).toHaveBeenCalledWith('/admin/simulation/daily/2026-12-08');
  });

  it('pages the table 20 by 20, while the chart keeps every day', async () => {
    const days = Array.from({ length: 25 }, (_, index) =>
      dayOn(`2026-11-${String(index + 1).padStart(2, '0')}`),
    );
    service.days.mockResolvedValue({ items: days, total: 25 });
    const element = await render();

    expect(element.querySelectorAll('tbody tr')).toHaveLength(20);
    expect(element.querySelector('app-pagination')?.textContent).toContain('1–20 de 25');

    fixture.componentInstance.handleTableOffset(20);
    await settle();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(service.days).toHaveBeenCalledTimes(1);
  });

  it('asks before clearing the history and reloads it', async () => {
    await render();
    ask.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    await fixture.componentInstance.handleClear();
    expect(service.clear).not.toHaveBeenCalled();
    await fixture.componentInstance.handleClear();
    await settle();

    expect(service.clear).toHaveBeenCalledTimes(1);
    expect(service.days).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.tableOffset()).toBe(0);
  });

  it('explains how to start when there are no days and it is off', async () => {
    service.days.mockResolvedValue({ items: [], total: 0 });
    settings.get.mockResolvedValue({ dailySimulation: false, dailySimulationScenario: 'S1' });

    const element = await render();

    expect(element.textContent).toContain('Apagada');
    expect(element.textContent).toContain('Aún no hay días simulados');
  });
});
