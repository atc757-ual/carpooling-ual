import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { ApiError } from '../../../core/models/api-error.model';
import { AdminOverviewService } from '../../../core/services/admin/admin-overview.service';
import { HeadingContentService } from '../../../core/services/ui/heading-content.service';
import { AdminCalibrationPage } from './admin-calibration.page';

const CALIBRATION = {
  thresholdMin: 5,
  days: [
    {
      day: '2026-11-28',
      isSynthetic: false,
      pickups: 12,
      avgDelayMin: 2.5,
      p50DelayMin: 1,
      p90DelayMin: 8,
      notices: { hits: 3, falseAlarms: 1, missed: 1 },
    },
    {
      day: '2026-11-27',
      isSynthetic: true,
      pickups: 8,
      avgDelayMin: 2.5,
      p50DelayMin: 2,
      p90DelayMin: 9,
      notices: { hits: 0, falseAlarms: 0, missed: 0 },
    },
  ],
};

// La franja del título la pinta el marco del panel: aquí se pinta aparte
function headingTabs(): string[] {
  const view = TestBed.inject(HeadingContentService).content()?.createEmbeddedView(null);
  view?.detectChanges();
  const host = document.createElement('div');
  host.append(...(view?.rootNodes ?? []));
  return [...host.querySelectorAll('.section-tabs__link')].map(
    (tab) => tab.textContent?.trim() ?? '',
  );
}

describe('AdminCalibrationPage', () => {
  let fixture: ComponentFixture<AdminCalibrationPage>;
  const calibration = vi.fn();

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminCalibrationPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: AdminOverviewService, useValue: { calibration } },
      ],
    });
    fixture = TestBed.createComponent(AdminCalibrationPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    calibration.mockResolvedValue(CALIBRATION);
  });

  it('shows whether the twin is right, marking the synthetic days', async () => {
    const root = await render();

    const summary = root.querySelector('.calibration__aside');
    const days = root.querySelector('.calibration__main');
    const values = [...(summary?.querySelectorAll('.twin__value') ?? [])].map((value) =>
      value.textContent?.trim(),
    );
    expect(values).toEqual(['20', '2.5 min', '75 %', '1']);
    expect(summary?.textContent).toContain('parece razonable');
    expect(days?.textContent).toContain('Datos sintéticos.');
    const rows = days?.querySelectorAll('tbody tr') ?? [];
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain('Sintético');
  });

  it('shows the error of the calibration report with a retry', async () => {
    calibration.mockRejectedValue(new ApiError('INTERNAL_ERROR', 500));
    const root = await render();

    expect(root.textContent).toContain('No hemos podido cargar el informe.');
    expect(root.querySelector('.twin__panel')).toBeNull();
  });

  it('pages the 30 days 10 by 10', async () => {
    const day = CALIBRATION.days[0];
    calibration.mockResolvedValue({
      ...CALIBRATION,
      days: Array.from({ length: 30 }, (_, index) => ({
        ...day,
        day: `2026-11-${String(index + 1).padStart(2, '0')}`,
      })),
    });
    const root = await render();

    expect(root.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(root.querySelector('app-pagination')?.textContent).toContain('1–10 de 30');

    fixture.componentInstance.tableOffset.set(20);
    fixture.detectChanges();
    expect(root.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(root.querySelector('tbody tr')?.textContent).toContain('21 nov');
  });

  it('shows the tabs of Gemelo digital', async () => {
    await render();

    expect(headingTabs()).toEqual([
      'En vivo',
      'Esquema',
      'Simulación',
      'Día a día',
      'Sugerencias',
      'Calibración',
    ]);
  });
});
