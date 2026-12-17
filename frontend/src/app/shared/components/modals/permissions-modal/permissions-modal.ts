import {
  afterNextRender,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  Input,
  signal,
  viewChild,
} from '@angular/core';
import { IonButton, IonIcon, ModalController } from '@ionic/angular';
import { translate, TranslocoPipe } from '@jsverse/transloco';
import { alertCircleOutline, warningOutline } from 'ionicons/icons';
import {
  LocationError,
  LocationService,
} from '../../../../core/services/location/location.service';
import { PushNotificationsService } from '../../../../core/services/push/push-notifications.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { LegalDocumentText } from '../../ui/legal-document/legal-document';
import { Illustration } from '../../ui/illustration/illustration';
import { ModalHeader } from '../modal-header/modal-header';

type PermissionStep = 'push' | 'location';
// blocked: el sistema no lo ha dado; failed: no se ha podido activar
type PermissionState = 'idle' | 'busy' | 'done' | 'blocked' | 'failed';

// El toast al darlo, con el mismo texto que al activarlo en Perfil o al publicar
const GRANTED_KEYS: Record<PermissionStep, string> = {
  push: 'permissions.enabled',
  location: 'screens.profileDeviceLocation.ubicacionDispositivoPermitida',
};

// Los permisos al entrar, uno por paso: primero las notificaciones (las que
// hacen funcionar la app) y después la ubicación (solo para momentos
// concretos). Cada paso con «Activar» y «Ahora no». Solo los del dispositivo:
// el consentimiento de la app para usar la ubicación se da al usarla («Usar mi
// ubicación») o en Perfil → Privacidad. Lo que no se active se volverá a
// ofrecer cuando haga falta
@Component({
  selector: 'app-permissions-modal',
  imports: [IonButton, IonIcon, LegalDocumentText, ModalHeader, Illustration, TranslocoPipe],
  templateUrl: './permissions-modal.html',
  styleUrls: ['../confirm-modal/confirm-modal.scss', './permissions-modal.scss'],
})
export class PermissionsModal {
  private readonly modalController = inject(ModalController);
  private readonly push = inject(PushNotificationsService);
  private readonly location = inject(LocationService);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);

  // Los pasa ModalController (componentProps)
  @Input() canAskPush = false;
  @Input() canAskLocation = false;

  readonly stepIndex = signal(0);
  readonly state = signal<PermissionState>('idle');
  readonly isReadingTerms = signal(false);
  protected readonly warningIcon = warningOutline;
  protected readonly errorIcon = alertCircleOutline;
  private readonly stepTitle = viewChild<ElementRef<HTMLElement>>('stepTitle');
  private readonly termsSection = viewChild<ElementRef<HTMLElement>>('terms');
  private readonly termsLink = viewChild<ElementRef<HTMLElement>>('termsLink');
  private readonly continueButton = viewChild('continueButton', { read: ElementRef });

  // Respondido (no activado o con error): en vez de «Activar» y «Ahora no»,
  // solo «Continuar»
  readonly isAnswered = computed(() => this.state() === 'blocked' || this.state() === 'failed');

  get steps(): PermissionStep[] {
    const steps: PermissionStep[] = [];
    if (this.canAskPush) {
      steps.push('push');
    }
    if (this.canAskLocation) {
      steps.push('location');
    }
    return steps;
  }

  get step(): PermissionStep {
    return this.steps[this.stepIndex()] ?? 'push';
  }

  async handleEnable(): Promise<void> {
    this.state.set('busy');
    const step = this.step;
    const result = step === 'push' ? await this.enablePush() : await this.enableLocation();
    await this.waitForPageFocus();
    if (result === 'done') {
      // Como al activarlo en Perfil o al publicar: lo dado se confirma con un
      // toast; lo que no, con el aviso del propio paso
      void this.toast.showSuccess(translate(GRANTED_KEYS[step]));
      await this.handleNext();
      return;
    }
    this.state.set(result);
    // «Activar» desaparece: el foco a «Continuar», para no perderlo (teclado y
    // lector de pantalla); el aviso se lee por su role="status"
    afterNextRender(() => void this.focusContinue(), { injector: this.injector });
  }

  // Al responder al aviso del navegador, el foco sigue un momento en él, fuera
  // de la página: el aviso y el foco en «Continuar» se ponen cuando vuelve,
  // para que el lector de pantalla los anuncie (si no, NVDA no dice nada)
  private waitForPageFocus(): Promise<void> {
    const view = this.document.defaultView;
    if (view === null || this.document.hasFocus()) {
      return Promise.resolve();
    }
    return new Promise((resolve) =>
      view.addEventListener('focus', () => resolve(), { once: true }),
    );
  }

  // ion-button no recibe el foco en su elemento: se da al botón de dentro,
  // cuando ya está pintado
  private async focusContinue(): Promise<void> {
    const host = this.continueButton()?.nativeElement as
      (HTMLElement & { componentOnReady?: () => Promise<unknown> }) | undefined;
    await host?.componentOnReady?.();
    (host?.shadowRoot?.querySelector('button') ?? host)?.focus();
  }

  // «Ahora no» y «Continuar»: el paso siguiente o, en el último, cerrar
  async handleNext(): Promise<void> {
    if (this.stepIndex() >= this.steps.length - 1) {
      await this.modalController.dismiss(null, 'close');
      return;
    }
    this.stepIndex.update((index) => index + 1);
    this.state.set('idle');
    // El foco al título del paso nuevo, para que el lector de pantalla lo lea
    afterNextRender(() => this.stepTitle()?.nativeElement.focus(), { injector: this.injector });
  }

  // «Uso de la ubicación» en la misma ventana (sin abrir otra encima), con la
  // flecha para volver al paso
  handleReadTerms(): void {
    this.isReadingTerms.set(true);
    afterNextRender(() => this.termsSection()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  handleCloseTerms(): void {
    this.isReadingTerms.set(false);
    afterNextRender(() => this.termsLink()?.nativeElement.focus(), { injector: this.injector });
  }

  private async enablePush(): Promise<PermissionState> {
    try {
      return (await this.push.enable()) ? 'done' : 'blocked';
    } catch (error) {
      reportError(error);
      return 'failed';
    }
  }

  // Solo el permiso del dispositivo: el sistema lo pide al leer la posición.
  // Sin señal el permiso ya está dado: cuenta como activada
  private async enableLocation(): Promise<PermissionState> {
    try {
      const permission = await this.location.requestDevicePermission();
      return permission === 'granted' ? 'done' : 'blocked';
    } catch (error) {
      if (!(error instanceof LocationError)) {
        this.state.set('idle');
        throw error;
      }
      return error.reason === 'unavailable' ? 'done' : 'blocked';
    }
  }
}
