import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { provideTestingTransloco } from '../../../core/i18n/testing-transloco';
import { DataExport } from '../../../core/models/data-export.model';
import { FileSavePlugin } from '../../../core/plugins/file-save-plugin';
import { ToastService } from '../../../core/services/ui/toast.service';
import { UsersService } from '../../../core/services/users/users.service';
import { dataExportFileName, ProfileDataExportModal } from './profile-data-export-modal';

const DATA: DataExport = {
  '@type': 'DataExport',
  formatVersion: 1,
  generatedAt: '2026-11-30T10:00:00.000Z',
  account: { email: 'ana@ual.es' },
};

describe('ProfileDataExportModal', () => {
  let fixture: ComponentFixture<ProfileDataExportModal>;
  let component: ProfileDataExportModal;
  let users: Record<string, ReturnType<typeof vi.fn>>;
  let save: ReturnType<typeof vi.fn>;
  let dismiss: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    users = {
      requestDataExport: vi.fn().mockResolvedValue(undefined),
      confirmDataExport: vi.fn().mockResolvedValue(DATA),
    };
    save = vi.fn().mockResolvedValue(undefined);
    dismiss = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [ProfileDataExportModal],
      providers: [
        provideIonicAngular(),
        provideTestingTransloco(),
        { provide: UsersService, useValue: users },
        { provide: FileSavePlugin, useValue: { save } },
        { provide: ModalController, useValue: { dismiss } },
        { provide: ToastService, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(ProfileDataExportModal);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function root(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists what the file includes before asking for the code', () => {
    expect(root().querySelector('app-identity-check')).not.toBeNull();
    expect(root().querySelectorAll('.identity-check__requirements li')).toHaveLength(5);
    expect(root().textContent).toContain('Qué incluye el fichero');
  });

  it('sends the code and, on checking it, keeps the data the API returns', async () => {
    await component.requestCode();
    await component.verifyCode('123456');

    expect(users['requestDataExport']).toHaveBeenCalled();
    expect(users['confirmDataExport']).toHaveBeenCalledWith('123456');
    expect(component.dataExport()).toEqual(DATA);
  });

  // Las casillas desaparecen: el foco va al aviso y el lector lo lee (WCAG 2.4.3)
  it('moves the focus to the notice that the data is ready', async () => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
    const element = fixture.nativeElement as HTMLElement;
    document.body.append(element);

    await component.verifyCode('123456');
    await fixture.whenStable();

    expect(document.activeElement).toBe(element.querySelector('.notice--success'));
    element.remove();
  });

  it('shows the data is ready, with the file name and the download button', async () => {
    await component.verifyCode('123456');

    expect(root().querySelector('app-identity-check')).toBeNull();
    expect(root().querySelector('.notice--success')?.textContent).toContain(
      'Tus datos están listos.',
    );
    expect(root().querySelector('.profile-data-export-modal__file-name')?.textContent).toBe(
      'carpooling-ual-mis-datos-2026-11-30.json',
    );
    expect(root().querySelector('.profile-data-export-modal__save')?.textContent).toContain(
      'Descargar',
    );
  });

  it('saves the data as a readable JSON file', async () => {
    await component.verifyCode('123456');

    await component.handleSave();

    expect(save).toHaveBeenCalledWith({
      fileName: 'carpooling-ual-mis-datos-2026-11-30.json',
      content: JSON.stringify(DATA, null, 2),
      mimeType: 'application/json',
      shareTitle: 'Descargar mis datos',
    });
    expect(component.isSaving()).toBe(false);
  });

  it('does nothing when saving without data or while it is already saving', async () => {
    await component.handleSave();
    expect(save).not.toHaveBeenCalled();

    await component.verifyCode('123456');
    component.isSaving.set(true);
    await component.handleSave();
    expect(save).not.toHaveBeenCalled();
  });

  it('tells the user when the file could not be saved and lets the error through', async () => {
    await component.verifyCode('123456');
    save.mockRejectedValue(new Error('disk full'));

    await expect(component.handleSave()).rejects.toThrow('disk full');

    expect(root().querySelector('[role="alert"]')?.textContent).toContain(
      'No hemos podido guardar el fichero.',
    );
    expect(component.isSaving()).toBe(false);
  });

  it('closes with the cancel role', () => {
    component.close();

    expect(dismiss).toHaveBeenCalledWith(null, 'cancel');
  });

  it('names the file after the day the data was generated', () => {
    expect(dataExportFileName('2026-12-01T00:15:00.000Z')).toBe(
      'carpooling-ual-mis-datos-2026-12-01.json',
    );
  });
});
