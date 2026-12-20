import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { AdminPlatformSettings } from '../../../core/models/admin-settings.model';
import { AdminSettingsService } from '../../../core/services/admin/admin-settings.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import {
  AdminSettingsPage,
  delayThresholdOptions,
  externalMailHint,
  lastChangeText,
  toSettingsSection,
} from './admin-settings.page';

const NEVER_CHANGED: AdminPlatformSettings = {
  multiDayPublishing: false,
  delayThresholdMin: 5,
  maxSeatsPerRequest: 1,
  externalMailDelivery: false,
  externalMailAvailable: true,
  externalMailRecipients: [],
  dailySimulation: false,
  dailySimulationScenario: 'S1',
  dailySimulationTimeWindowMin: 0,
  searchRangeControl: 'question',
  updatedAt: null,
  updatedBy: null,
};

describe('AdminSettingsPage', () => {
  let fixture: ComponentFixture<AdminSettingsPage>;
  const get = vi.fn();
  const update = vi.fn();
  const showSuccess = vi.fn().mockResolvedValue(undefined);
  const showError = vi.fn().mockResolvedValue(undefined);

  // La tarjeta elegida en la URL (?section=); sin ella, la primera
  async function render(section?: string): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [AdminSettingsPage],
      providers: [
        provideRouter([]),
        provideAppTransloco(),
        provideIonicAngular(),
        { provide: AdminSettingsService, useValue: { get, update } },
        { provide: ToastService, useValue: { showSuccess, showError } },
      ],
    });
    fixture = TestBed.createComponent(AdminSettingsPage);
    if (section !== undefined) {
      fixture.componentRef.setInput('section', section);
    }
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue(NEVER_CHANGED);
  });

  it('says who changed the settings last and when', () => {
    expect(lastChangeText(NEVER_CHANGED)).toBe('Sin cambios desde la instalación.');
    const changed = { ...NEVER_CHANGED, updatedAt: '2026-11-24T09:30:00.000Z' };
    expect(lastChangeText({ ...changed, updatedBy: { id: 'a1', name: 'Ana García' } })).toMatch(
      /^Último cambio: .*2026.* · Ana García\.$/,
    );
    expect(lastChangeText({ ...changed, updatedBy: null })).toMatch(/· una cuenta eliminada\.$/);
  });

  it('shows the switch off, named and described', async () => {
    const root = await render();
    const toggle = root.querySelector('ion-toggle') as HTMLIonToggleElement;

    expect(toggle.checked).toBe(false);
    // Ionic pasa los aria-* del interruptor a su control interno: aquí se
    // comprueba que existen los textos a los que apuntan
    expect(root.querySelector('#multi-day-title')?.textContent).toBe(
      'Publicar varios días a la vez',
    );
    expect(root.querySelector('#multi-day-hint')?.textContent).toContain('hasta un mes');
    expect(root.textContent).toContain('Sin cambios desde la instalación.');
  });

  it('saves the switch at once and shows the new last change', async () => {
    await render();
    update.mockResolvedValue({
      multiDayPublishing: true,
      delayThresholdMin: 5,
      updatedAt: '2026-11-24T09:30:00.000Z',
      updatedBy: { id: 'a1', name: 'Ana García' },
    });

    await fixture.componentInstance.handleMultiDay(true);
    fixture.detectChanges();

    expect(update).toHaveBeenCalledWith({ multiDayPublishing: true });
    expect(showSuccess).toHaveBeenCalled();
    expect(fixture.componentInstance.isMultiDayChecked()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Ana García');

    await fixture.componentInstance.handleMultiDay(true);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('puts the switch back and shows the error when saving fails', async () => {
    await render();
    update.mockRejectedValue(new Error('down'));

    await fixture.componentInstance.handleMultiDay(true);

    expect(showError).toHaveBeenCalled();
    expect(fixture.componentInstance.isMultiDayChecked()).toBe(false);
    expect(fixture.componentInstance.isSaving()).toBe(false);
  });

  it('offers to retry when the settings cannot be loaded', async () => {
    get.mockRejectedValueOnce(new Error('down'));
    const root = await render();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'No hemos podido cargar los ajustes.',
    );

    fixture.componentInstance.handleRetry();
    await fixture.whenStable();

    expect(get).toHaveBeenCalledTimes(2);
    expect(root.querySelector('ion-toggle')).not.toBeNull();
  });

  it('offers the delay thresholds, with the saved one even if unusual', () => {
    expect(delayThresholdOptions(5)).toEqual([3, 5, 7, 10, 15, 20]);
    expect(delayThresholdOptions(8)).toEqual([3, 5, 7, 8, 10, 15, 20]);
  });

  it('saves the delay threshold at once', async () => {
    await render();
    update.mockResolvedValue({ ...NEVER_CHANGED, delayThresholdMin: 10 });

    await fixture.componentInstance.handleDelayThreshold(10);

    expect(update).toHaveBeenCalledWith({ delayThresholdMin: 10 });
    expect(showSuccess).toHaveBeenCalledWith('Se avisará del retraso a partir de 10 min.');
    expect(fixture.componentInstance.delayThresholdMin()).toBe(10);

    await fixture.componentInstance.handleDelayThreshold(10);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('puts the saved threshold back when saving fails', async () => {
    await render();
    update.mockRejectedValue(new Error('down'));

    await fixture.componentInstance.handleDelayThreshold(15);

    expect(showError).toHaveBeenCalled();
    expect(fixture.componentInstance.delayThresholdMin()).toBe(5);
  });

  // Una plaza por persona desde el 03/12/2026; el panel puede subirlo
  it('saves the seats per request at once, and puts them back when it fails', async () => {
    await render();
    update.mockResolvedValue({ ...NEVER_CHANGED, maxSeatsPerRequest: 2 });

    await fixture.componentInstance.handleMaxSeats(2);
    expect(update).toHaveBeenCalledWith({ maxSeatsPerRequest: 2 });
    expect(showSuccess).toHaveBeenCalledWith('Se pueden pedir hasta 2 plazas por solicitud.');
    expect(fixture.componentInstance.maxSeatsPerRequest()).toBe(2);

    await fixture.componentInstance.handleMaxSeats(2);
    expect(update).toHaveBeenCalledTimes(1);

    update.mockResolvedValue(NEVER_CHANGED);
    await fixture.componentInstance.handleMaxSeats(1);
    expect(showSuccess).toHaveBeenLastCalledWith('Cada persona pide solo su plaza.');

    update.mockRejectedValue(new Error('down'));
    await fixture.componentInstance.handleMaxSeats(3);
    expect(showError).toHaveBeenCalled();
    expect(fixture.componentInstance.maxSeatsPerRequest()).toBe(1);
  });

  // La forma de elegir el rango de horas en Buscar: A por defecto
  it('saves how the search picks the time range, and puts it back when it fails', async () => {
    await render('search');
    expect(fixture.componentInstance.searchRangeControl()).toBe('question');
    update.mockResolvedValue({ ...NEVER_CHANGED, searchRangeControl: 'tape' });

    await fixture.componentInstance.handleSearchRangeControl('tape');
    expect(update).toHaveBeenCalledWith({ searchRangeControl: 'tape' });
    expect(showSuccess).toHaveBeenCalledWith(
      'Buscar enseña ahora el rango de horas como «B · La cinta de horas».',
    );
    expect(fixture.componentInstance.searchRangeControl()).toBe('tape');

    await fixture.componentInstance.handleSearchRangeControl('tape');
    expect(update).toHaveBeenCalledTimes(1);

    update.mockRejectedValue(new Error('down'));
    await fixture.componentInstance.handleSearchRangeControl('question');
    expect(showError).toHaveBeenCalled();
    expect(fixture.componentInstance.searchRangeControl()).toBe('tape');
  });

  // La simulación diaria (sintética): apagada por defecto, con su escenario
  it('turns the daily simulation on and off and picks its scenario', async () => {
    const root = await render('daily');
    expect(root.querySelector('ion-toggle')?.getAttribute('aria-label')).toBe(
      'Simular un día por fecha (sintético)',
    );
    expect(root.textContent).toContain('No son datos de uso real');

    update.mockResolvedValue({ ...NEVER_CHANGED, dailySimulation: true });
    await fixture.componentInstance.daily.handleToggle(true);
    expect(update).toHaveBeenCalledWith({ dailySimulation: true });
    expect(showSuccess).toHaveBeenCalledWith(
      'Simulación diaria encendida: se simulan los días que faltan.',
    );

    update.mockResolvedValue({ ...NEVER_CHANGED, dailySimulationScenario: 'S3' });
    await fixture.componentInstance.daily.handleScenario('S3');
    expect(update).toHaveBeenLastCalledWith({ dailySimulationScenario: 'S3' });
    expect(fixture.componentInstance.daily.scenario()).toBe('S3');

    update.mockRejectedValue(new Error('down'));
    await fixture.componentInstance.daily.handleToggle(true);
    expect(fixture.componentInstance.daily.isChecked()).toBe(false);
    await fixture.componentInstance.daily.handleScenario('S5');
    expect(fixture.componentInstance.daily.scenario()).toBe('S3');
  });

  // El margen de la simulación diaria: lo puede cambiar una sugerencia del
  // gemelo; aquí se deshace a mano
  it('changes the time window of the daily simulation, with the saved one among the options', async () => {
    await render('daily');
    const { daily } = fixture.componentInstance;
    expect(daily.timeWindowOptions()).toEqual([0, 15, 25, 35, 45, 60]);

    update.mockResolvedValue({ ...NEVER_CHANGED, dailySimulationTimeWindowMin: 25 });
    await daily.handleTimeWindow(25);
    expect(update).toHaveBeenCalledWith({ dailySimulationTimeWindowMin: 25 });
    expect(showSuccess).toHaveBeenCalledWith('Los días nuevos se simulan con un margen de 25 min.');

    update.mockResolvedValue({ ...NEVER_CHANGED, dailySimulationTimeWindowMin: 0 });
    await daily.handleTimeWindow(0);
    expect(showSuccess).toHaveBeenLastCalledWith('Los días nuevos usan el margen del escenario.');

    update.mockRejectedValue(new Error('down'));
    await daily.handleTimeWindow(70);
    expect(daily.timeWindow()).toBe(0);
    expect(daily.timeWindowOptions()).toContain(0);
  });

  it('shows one card at a time, the first without a section in the URL', async () => {
    expect(toSettingsSection(undefined)).toBe('recurring');
    expect(toSettingsSection('unknown')).toBe('recurring');
    expect(toSettingsSection('mail')).toBe('mail');

    const root = await render('seats');
    const titles = [...root.querySelectorAll('.settings__main h2')].map((h) => h.textContent);
    expect(titles).toEqual(['Plazas máximas']);
    expect(root.querySelectorAll('app-filter-chips ion-chip')).toHaveLength(6);
  });

  it('puts the chosen card in the URL', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await fixture.componentInstance.handleSection('mail');

    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { section: 'mail' } }),
    );
  });

  it('explains the real emails: no server, no recipients or who receives them', () => {
    expect(externalMailHint(undefined)).toContain('EXTERNAL_SMTP_*');
    expect(externalMailHint({ ...NEVER_CHANGED, externalMailAvailable: false })).toContain(
      'todos los correos van a Mailpit',
    );
    expect(externalMailHint(NEVER_CHANGED)).toContain('sin ninguna dirección');
    expect(
      externalMailHint({ ...NEVER_CHANGED, externalMailRecipients: ['ana@gmail.com'] }),
    ).toContain('las direcciones de abajo');
  });

  it('cannot turn on the real emails without the external server', async () => {
    get.mockResolvedValue({ ...NEVER_CHANGED, externalMailAvailable: false });
    const root = await render('mail');

    const toggle = root.querySelector('ion-toggle') as HTMLIonToggleElement;
    expect(toggle.disabled).toBe(true);
  });

  it('saves the real emails switch and puts it back when it fails', async () => {
    await render('mail');
    update.mockResolvedValue({ ...NEVER_CHANGED, externalMailDelivery: true });

    await fixture.componentInstance.handleExternalMail(true);
    expect(update).toHaveBeenCalledWith({ externalMailDelivery: true });
    expect(fixture.componentInstance.isExternalMailChecked()).toBe(true);
    await fixture.componentInstance.handleExternalMail(true);
    expect(update).toHaveBeenCalledTimes(1);

    update.mockRejectedValue(new Error('down'));
    await fixture.componentInstance.handleExternalMail(false);
    expect(showError).toHaveBeenCalled();
    expect(fixture.componentInstance.isExternalMailChecked()).toBe(true);
  });

  it('lists the recipients and saves the new list at once', async () => {
    get.mockResolvedValue({ ...NEVER_CHANGED, externalMailRecipients: ['ana@gmail.com'] });
    const root = await render('mail');
    expect(root.querySelector('ion-item')?.textContent).toContain('ana@gmail.com');
    update.mockResolvedValue({
      ...NEVER_CHANGED,
      externalMailRecipients: ['ana@gmail.com', 'bob@ual.es'],
    });

    await fixture.componentInstance.handleRecipients(['ana@gmail.com', 'bob@ual.es']);

    expect(update).toHaveBeenCalledWith({
      externalMailRecipients: ['ana@gmail.com', 'bob@ual.es'],
    });
    expect(showSuccess).toHaveBeenCalledWith('Lista de direcciones guardada.');
  });
});
