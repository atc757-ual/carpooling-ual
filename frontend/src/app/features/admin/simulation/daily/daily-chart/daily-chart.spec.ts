import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { dayOn, HOLIDAY, RAINY_DAY } from '../daily.testing';
import { DailyChart } from './daily-chart';
import { dailyChart, dailyChartLabel } from './daily-chart.util';

const SIZE = { width: 200, height: 100 };

describe('dailyChart', () => {
  it('cuts the lines on days not simulated instead of drawing a zero', () => {
    const chart = dailyChart([RAINY_DAY, HOLIDAY, dayOn('2026-12-07')], SIZE);

    // 07 (simulado), 08 (festivo), 09 (simulado): dos tramos de un punto
    expect(chart.covered).toHaveLength(2);
    expect(chart.avoided).toEqual(['0,90.8', '200,90.8']);
    expect(chart.avoidedDots).toHaveLength(2);
    expect(chart.marks.map((mark) => mark.isSimulated)).toEqual([true, false, true]);
    expect(chart.marks.map((mark) => mark.isRainy)).toEqual([false, false, true]);
  });

  it('draws the targets of 15 % and 70 %', () => {
    const chart = dailyChart([dayOn('2026-12-03')], SIZE);

    expect(chart.avoidedTargetY).toBe(85);
    expect(chart.coveredTargetY).toBe(30);
    expect(chart.marks[0].x).toBe(0);
  });

  it('describes the series for screen readers', () => {
    expect(dailyChartLabel([HOLIDAY])).toBe('Aún no hay días simulados');
    expect(dailyChartLabel([dayOn('2026-12-03'), HOLIDAY])).toContain('1 días simulados');
  });
});

describe('DailyChart', () => {
  it('paints the series as an image with its description and legend', () => {
    TestBed.configureTestingModule({
      imports: [DailyChart],
      providers: [provideIonicAngular()],
    });
    const fixture = TestBed.createComponent(DailyChart);
    fixture.componentRef.setInput('days', [dayOn('2026-12-07'), HOLIDAY, RAINY_DAY]);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('svg')?.getAttribute('role')).toBe('img');
    expect(element.querySelector('svg')?.getAttribute('aria-label')).toContain('2 días simulados');
    expect(element.querySelectorAll('.daily-chart__gap')).toHaveLength(1);
    expect(element.querySelectorAll('.daily-chart__rain')).toHaveLength(1);
    expect(element.textContent).toContain('09/12');
    expect(element.textContent).toContain('Sin simular (fin de semana o festivo)');
  });
});
