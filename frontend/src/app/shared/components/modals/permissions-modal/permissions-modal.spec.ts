import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { provideTestingTransloco } from '../../../../core/i18n/testing-transloco';
import {
  LocationError,
  LocationService,
} from '../../../../core/services/location/location.service';
import { LegalDocumentsService } from '../../../../core/services/users/legal-documents.service';
import { PushNotificationsService } from '../../../../core/services/push/push-notifications.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { PermissionsModal } from './permissions-modal';

// El texto de cada elemento al que se ha llamado focus(): el botón de dentro de
// ion-button cuenta como el propio ion-button. Se mira si llegó, no si fue el
// último: Ionic puede llamar después a focus() en otros elementos
function focusedTexts(focus: { mock: { contexts: unknown[] } }): string[] {
  return focus.mock.contexts.map((context) => {
    const target = context as HTMLElement;
    const host = (target.getRootNode() as ShadowRoot).host ?? target;
    return host.textContent?.trim() ?? '';
  });
}

describe('PermissionsModal', () => {
  let fixture: ComponentFixture<PermissionsModal>;
  const enable = vi.fn();
  const requestDevicePermission = vi.fn();
  const dismiss = vi.fn().mockResolvedValue(true);
  const showSuccess = vi.fn().mockResolvedValue(undefined);

  function render(inputs: Partial<PermissionsModal>): PermissionsModal {
    TestBed.configureTestingModule({
      imports: [PermissionsModal],
      providers: [
        provideIonicAngular(),
        provideTestingTransloco(),
        { provide: PushNotificationsService, useValue: { enable } },
        { provide: LocationService, useValue: { requestDevicePermission } },
        { provide: ModalController, useValue: { dismiss } },
        { provide: ToastService, useValue: { showSuccess } },
        {
          provide: LegalDocumentsService,
          useValue: {
            getCurrent: vi.fn().mockResolvedValue({
              type: 'location',
              version: '1.0',
              content: '<p>Para rellenar de dónde sales.</p>',
              summary: null,
              publishedAt: null,
            }),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(PermissionsModal);
    Object.assign(fixture.componentInstance, inputs);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function title(): string | undefined {
    return root().querySelector('.permissions__title')?.textContent?.trim();
  }

  function buttons(): string[] {
    return Array.from(root().querySelectorAll('.confirm__actions ion-button')).map(
      (button) => button.textContent?.trim() ?? '',
    );
  }

  // La página con el foco, como al pulsar «Activar» (en el CI no lo tiene)
  let hasFocus: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    requestDevicePermission.mockResolvedValue('granted');
    hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  });

  afterEach(() => {
    hasFocus.mockRestore();
  });

  // El foco va al título en el segundo: sin la descripción, el lector no decía
  // para qué sirve
  it('describes the title of each permission with what it is for', async () => {
    const page = render({ canAskPush: true, canAskLocation: true });
    const description = (): string | undefined => {
      const id = root().querySelector('.permissions__title')?.getAttribute('aria-describedby');
      return root()
        .querySelector('#' + id)
        ?.textContent?.trim();
    };

    expect(description()).toContain('Para avisarte de tus viajes y mensajes');
    await page.handleNext();
    fixture.detectChanges();
    expect(description()).toContain('Para rellenar direcciones');
  });

  it('asks for the notifications first and the location after', () => {
    const modal = render({ canAskPush: true, canAskLocation: true });

    expect(modal.steps).toEqual(['push', 'location']);
    expect(title()).toBe('¿Te avisamos de tus viajes?');
    expect(buttons()).toEqual(['Activar', 'Ahora no']);
    expect(root().querySelector('.permissions__progress')?.textContent).toContain('Paso 1 de 2');
  });

  it('shows a single step without the dots when only one is missing', () => {
    const modal = render({ canAskLocation: true });

    expect(modal.step).toBe('location');
    expect(title()).toBe('¿Usamos tu ubicación?');
    expect(root().querySelector('.permissions__progress')).toBeNull();
  });

  it('goes to the next step when the permission is given', async () => {
    const modal = render({ canAskPush: true, canAskLocation: true });
    enable.mockResolvedValue(true);

    await modal.handleEnable();
    fixture.detectChanges();

    expect(modal.step).toBe('location');
    expect(modal.state()).toBe('idle');
    expect(title()).toBe('¿Usamos tu ubicación?');
    expect(requestDevicePermission).not.toHaveBeenCalled();
  });

  it('confirms with a toast each permission that is given, and only those', async () => {
    const modal = render({ canAskPush: true, canAskLocation: true });
    enable.mockResolvedValue(true);

    await modal.handleEnable();
    expect(showSuccess).toHaveBeenCalledWith(
      'Te avisaremos aunque no tengas Carpooling UAL abierto.',
    );

    await modal.handleEnable();
    expect(showSuccess).toHaveBeenLastCalledWith('Ubicación del dispositivo permitida.');
    expect(showSuccess).toHaveBeenCalledTimes(2);
  });

  it('shows no toast when a permission is not given', async () => {
    const modal = render({ canAskPush: true });
    enable.mockResolvedValue(false);

    await modal.handleEnable();

    expect(showSuccess).not.toHaveBeenCalled();
  });

  // Se mira a qué elemento se llama focus(), no document.activeElement: en el
  // CI, con la cobertura, el documento puede no tener el foco y activeElement
  // se queda en el body aunque el código lo haga bien
  it('moves the focus to the title of the new step', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const modal = render({ canAskPush: true, canAskLocation: true });

    await modal.handleNext();
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(focusedTexts(focus)).toContain('¿Usamos tu ubicación?');
    });
    focus.mockRestore();
  });

  it('closes after the last step', async () => {
    const modal = render({ canAskPush: true });

    await modal.handleNext();

    expect(dismiss).toHaveBeenCalledWith(null, 'close');
    expect(enable).not.toHaveBeenCalled();
  });

  it('says it is not on and offers to continue when the notifications are refused', async () => {
    const modal = render({ canAskPush: true, canAskLocation: true });
    enable.mockResolvedValue(false);

    await modal.handleEnable();
    fixture.detectChanges();

    expect(modal.state()).toBe('blocked');
    expect(modal.isAnswered()).toBe(true);
    expect(root().querySelector('.notice--warning')?.textContent).toContain('No se ha activado');
    expect(buttons()).toEqual(['Continuar']);
  });

  // Tras responder al aviso del navegador, el foco sigue en él: NVDA solo
  // anuncia el aviso y «Continuar» si se ponen cuando vuelve a la página
  it('waits for the page to get the focus back before showing the outcome', async () => {
    const modal = render({ canAskPush: true, canAskLocation: true });
    enable.mockResolvedValue(false);
    hasFocus.mockReturnValue(false);

    const enabling = modal.handleEnable();
    await vi.waitFor(() => expect(enable).toHaveBeenCalled());
    await Promise.resolve();
    expect(modal.state()).toBe('busy');

    window.dispatchEvent(new Event('focus'));
    await enabling;
    expect(modal.state()).toBe('blocked');
  });

  it('shows the error in red when the notifications fail', async () => {
    const report = vi.spyOn(globalThis, 'reportError').mockImplementation(() => undefined);
    const modal = render({ canAskPush: true });
    enable.mockRejectedValue(new Error('no'));

    await modal.handleEnable();
    fixture.detectChanges();

    expect(modal.state()).toBe('failed');
    expect(report).toHaveBeenCalled();
    expect(root().querySelector('.notice--danger')).not.toBeNull();
    report.mockRestore();
  });

  it('moves the focus to Continue when the permission is not given', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const modal = render({ canAskLocation: true });
    requestDevicePermission.mockResolvedValue('prompt');

    await modal.handleEnable();
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(focusedTexts(focus)).toContain('Continuar');
    });
    focus.mockRestore();
  });

  // Solo el permiso del dispositivo: el consentimiento de la app es otra cosa
  it('asks only for the device permission of the location', async () => {
    const modal = render({ canAskLocation: true });

    await modal.handleEnable();

    expect(requestDevicePermission).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledWith(null, 'close');
  });

  it('rethrows unexpected errors when asking for the location', async () => {
    const modal = render({ canAskLocation: true });
    requestDevicePermission.mockRejectedValueOnce(new Error('boom'));

    await expect(modal.handleEnable()).rejects.toThrow('boom');
    expect(modal.state()).toBe('idle');
  });

  it('tells a refused location apart from having no signal', async () => {
    const modal = render({ canAskLocation: true });
    requestDevicePermission.mockRejectedValueOnce(new LocationError('denied'));
    await modal.handleEnable();
    expect(modal.state()).toBe('blocked');

    requestDevicePermission.mockRejectedValueOnce(new LocationError('unavailable'));
    await modal.handleEnable();
    expect(dismiss).toHaveBeenCalledWith(null, 'close');
  });

  // Sin abrir otra ventana encima: el texto en la misma, con la flecha
  it('shows the location terms in the same window and goes back', async () => {
    const modal = render({ canAskLocation: true });

    modal.handleReadTerms();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().textContent).toContain('Para rellenar de dónde sales.');
    });
    expect(root().querySelector('.modal-back-button')).not.toBeNull();
    expect(title()).toBeUndefined();

    modal.handleCloseTerms();
    fixture.detectChanges();
    expect(title()).toBe('¿Usamos tu ubicación?');
  });
});
