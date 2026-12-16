import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { IonButton, IonIcon, IonSpinner } from '@ionic/angular';
import { carOutline, exitOutline } from 'ionicons/icons';
import { translate, TranslocoPipe } from '@jsverse/transloco';
import { ApiError } from '../../../../core/models/api-error.model';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { getFirstName } from '../../../matching/trip-driver/trip-driver';
import { formatTime } from '../../../matching/trip-results';
import { focusStatic } from '../../../../shared/utils/lost-focus.util';
import { ModalHeader } from '../../../../shared/components/modals/modal-header/modal-header';
import { DelayAlternatives } from '../delay-alternatives/delay-alternatives';
import { injectPendingReplacement } from '../pending-replacement';

// La hoja sube a la vez que se abren las opciones y Ionic se queda el foco
// en ella al terminar (unos 500 ms): después se vuelve a poner en el título
const SHEET_FOCUS_RETRY_MS = 600;

// Lo que puede hacer el pasajero cuando su conductor llega tarde, con lo que
// supone cada cosa: esperar, pedir plaza en otro viaje sin soltar la suya o
// dejar este. En escritorio, dentro de una ventana (que pone el título); en
// el móvil, en la propia hoja del viaje, con su título. «Esperar» y «Dejar el
// viaje», pequeños, al lado de su opción
@Component({
  selector: 'app-delay-options',
  imports: [IonButton, IonIcon, IonSpinner, TranslocoPipe, ModalHeader, DelayAlternatives],
  templateUrl: './delay-options.html',
  styleUrl: './delay-options.scss',
})
export class DelayOptions {
  private readonly requests = inject(SeatRequestsService);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);

  readonly request = input.required<SeatRequest>();
  readonly trip = input.required<Trip>();
  // En la hoja del móvil: con su propio título; en la ventana, con su cabecera
  readonly isInSheet = input(false);
  // Vuelve al viaje (esperar o la ✕) o va a ver otro viaje
  readonly closed = output<void>();
  // Ha dejado el viaje: su plaza ya está libre
  readonly left = output<SeatRequest>();

  // «Dejar el viaje» pide confirmación en la misma hoja o ventana (sin abrir
  // otra encima): las opciones se cambian por la pregunta, y «Esperar» cierra
  readonly isConfirmingLeave = signal(false);
  readonly isLeaving = signal(false);
  protected readonly carIcon = carOutline;
  protected readonly exitIcon = exitOutline;
  protected readonly formatTime = formatTime;
  protected readonly firstName = getFirstName;

  readonly pending = injectPendingReplacement(this.request);
  readonly driverName = computed(() => getFirstName(this.trip().driver.name));
  readonly titleKey = computed(() =>
    this.isConfirmingLeave()
      ? 'request.driverDelay.confirmHeader'
      : 'request.driverDelay.optionsTitle',
  );
  // Al cambiar el contenido entero, el foco va a su título (o, en la ventana,
  // a la pregunta): si no, se quedaría en un botón que ya no está (WCAG 2.4.3)
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
  private readonly confirmText = viewChild<ElementRef<HTMLElement>>('confirmText');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const title = this.title()?.nativeElement;
      if (!title) {
        return;
      }
      focusStatic(title);
      const timer = setTimeout(() => {
        const active = document.activeElement;
        if (active === document.body || active?.tagName === 'ION-MODAL') {
          focusStatic(title);
        }
      }, SHEET_FOCUS_RETRY_MS);
      destroyRef.onDestroy(() => clearTimeout(timer));
    });
  }

  handleLeave(): void {
    this.isConfirmingLeave.set(true);
    afterNextRender(
      () => {
        const target = this.title()?.nativeElement ?? this.confirmText()?.nativeElement;
        if (target) {
          focusStatic(target);
        }
      },
      { injector: this.injector },
    );
  }

  async handleConfirmLeave(): Promise<void> {
    if (this.isLeaving()) {
      return;
    }
    this.isLeaving.set(true);
    try {
      const updated = await this.requests.leaveDelayed(this.request().id);
      this.left.emit(updated);
      void this.toast.showSuccess(translate('request.driverDelay.left'));
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
    } finally {
      this.isLeaving.set(false);
    }
  }
}
