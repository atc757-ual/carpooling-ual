import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { provideAppTransloco } from '../../../../core/i18n/testing-transloco';
import { AdminTwinSuggestionsService } from '../../../../core/services/admin/admin-twin-suggestions.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { AdminTwinSuggestionsPage } from './admin-twin-suggestions.page';
import { suggestionView } from './suggestion-labels';
import { suggestionOf, WINDOW_DISMISSED } from './suggestions.testing';

describe('suggestionView', () => {
  it('says what changes, where and when it was decided', () => {
    expect(suggestionView(suggestionOf())).toMatchObject({
      title: 'Aviso de retraso del conductor',
      scope: 'Cambia la app real',
      change: '5 min → 7 min',
      status: 'Pendiente',
      decided: null,
      isRealApp: true,
    });
    const window = suggestionView(WINDOW_DISMISSED);
    expect(window).toMatchObject({
      title: 'Margen horario de la simulación diaria',
      scope: 'Solo la simulación diaria',
      status: 'Descartada',
      isRealApp: false,
    });
    expect(window.decided).not.toBeNull();
  });
});

describe('AdminTwinSuggestionsPage', () => {
  let fixture: ComponentFixture<AdminTwinSuggestionsPage>;
  const service = { list: vi.fn(), accept: vi.fn(), dismiss: vi.fn() };
  const ask = vi.fn();
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminTwinSuggestionsPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        provideRouter([]),
        { provide: AdminTwinSuggestionsService, useValue: service },
        { provide: ConfirmService, useValue: { ask } },
        { provide: ToastService, useValue: toast },
      ],
    });
    fixture = TestBed.createComponent(AdminTwinSuggestionsPage);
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
    service.list.mockResolvedValue({ items: [suggestionOf(), WINDOW_DISMISSED], total: 2 });
    service.accept.mockResolvedValue(suggestionOf({ status: 'accepted' }));
    service.dismiss.mockResolvedValue(suggestionOf({ status: 'dismissed' }));
  });

  it('shows the synthetic notice, the pending card and the history', async () => {
    const element = await render();

    expect(element.querySelector('.notice--warning')?.textContent).toContain(
      'Salen de la simulación diaria',
    );
    const card = element.querySelector('.suggestions__card');
    expect(card?.textContent).toContain('5 min → 7 min');
    expect(card?.textContent).toContain('Cambia la app real');
    const names = [...(card?.querySelectorAll('ion-button') ?? [])].map((button) =>
      // Ionic pasa el nombre a su botón interno
      (button.shadowRoot?.querySelector('button') ?? button).getAttribute('aria-label'),
    );
    expect(names).toEqual([
      'Descartar: Aviso de retraso del conductor',
      'Aceptar: Aviso de retraso del conductor',
    ]);
    expect(card?.textContent).toContain('Sale de la simulación diaria');
    expect(element.querySelector('tbody')?.textContent).toContain('Descartada');
    expect(element.querySelector('aside')?.textContent).toContain('Qué pasa al aceptar');
  });

  it('asks before changing the real app, and does nothing if cancelled', async () => {
    await render();
    ask.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    await fixture.componentInstance.handleAccept(suggestionOf());
    expect(service.accept).not.toHaveBeenCalled();
    await fixture.componentInstance.handleAccept(suggestionOf());

    expect(service.accept).toHaveBeenCalledWith('s-delay');
    expect(toast.showSuccess).toHaveBeenCalledWith(
      'Sugerencia aceptada: el ajuste ya ha cambiado.',
    );
    await settle();
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it('accepts a change of the simulation without asking', async () => {
    await render();

    await fixture.componentInstance.handleAccept(
      suggestionOf({ id: 's-window', target: 'simulation' }),
    );

    expect(ask).not.toHaveBeenCalled();
    expect(service.accept).toHaveBeenCalledWith('s-window');
  });

  it('dismisses, and shows the error when deciding fails', async () => {
    await render();

    await fixture.componentInstance.handleDismiss(suggestionOf());
    expect(toast.showSuccess).toHaveBeenCalledWith('Sugerencia descartada: no cambia nada.');
    service.dismiss.mockRejectedValue(new Error('down'));
    await fixture.componentInstance.handleDismiss(suggestionOf());

    expect(toast.showError).toHaveBeenCalled();
    expect(fixture.componentInstance.decidingId()).toBeNull();
  });

  it('explains when there is nothing pending', async () => {
    service.list.mockResolvedValue({ items: [], total: 0 });

    const element = await render();

    expect(element.textContent).toContain('No hay sugerencias pendientes');
    expect(element.querySelector('table')).toBeNull();
  });
});
