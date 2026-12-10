import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { AdminDailySimulationService } from '../../../../../core/services/admin/admin-daily-simulation.service';
import { dayOn, HOLIDAY, RAINY_DAY, tripAt } from '../daily.testing';
import { DailyDayDetail } from './daily-day-detail';

describe('DailyDayDetail', () => {
  let fixture: ComponentFixture<DailyDayDetail>;
  const service = { day: vi.fn(), trips: vi.fn() };

  async function render(date: string): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [DailyDayDetail],
      providers: [
        provideIonicAngular(),
        { provide: AdminDailySimulationService, useValue: service },
      ],
    });
    fixture = TestBed.createComponent(DailyDayDetail);
    fixture.componentRef.setInput('date', date);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    for (let round = 0; round < 3; round++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    service.trips.mockResolvedValue({ items: [tripAt('t1'), tripAt('t2', 500)], total: 45 });
  });

  it('shows the profile, the settings, the weather and the delays of the day', async () => {
    service.day.mockResolvedValue(RAINY_DAY);

    const element = await render('2026-12-09');

    const text = element.textContent ?? '';
    expect(text).toContain('miércoles, 9 de diciembre de 2026');
    expect(text).toContain('Supuesto');
    expect(text).toContain('Aviso de retraso a los 5 min');
    expect(text).toContain('Lluvia, 3,2 mm');
    expect(text).toContain('rehecho al llegar el dato');
    expect(text).toContain('12 avisos');
    expect(text).toContain('40 % no había plazas');
  });

  it('links the source of a documented factor', async () => {
    service.day.mockResolvedValue(
      dayOn('2026-12-03', {
        attendance: { value: 1, source: 'https://www.ual.es/calendario', isAssumption: false },
      }),
    );

    const element = await render('2026-12-03');

    const link = element.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://www.ual.es/calendario');
    expect(link?.textContent).toContain('Fuente');
  });

  it('lists the trips and moves between pages', async () => {
    service.day.mockResolvedValue(dayOn('2026-12-03'));

    const element = await render('2026-12-03');

    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(element.textContent).toContain('08:05');
    expect(element.textContent).toContain('1–20 de 45 viajes');
    fixture.componentInstance.handleNext();
    await settle();
    expect(service.trips).toHaveBeenLastCalledWith('2026-12-03', { offset: 20, limit: 20 });
    fixture.componentInstance.handlePrevious();
    await settle();
    expect(service.trips).toHaveBeenLastCalledWith('2026-12-03', { offset: 0, limit: 20 });
  });

  it('says a holiday has no trips, with its reason', async () => {
    service.day.mockResolvedValue(HOLIDAY);
    service.trips.mockResolvedValue({ items: [], total: 0 });

    const element = await render('2026-12-08');

    expect(element.textContent).toContain('Festivo (Inmaculada Concepción)');
    expect(element.textContent).toContain('Este día no se simula');
  });
});
