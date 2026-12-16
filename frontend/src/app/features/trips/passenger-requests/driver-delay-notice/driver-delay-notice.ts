import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { IonButton, IonModal } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { getFirstName } from '../../../matching/trip-driver/trip-driver';
import { formatTime } from '../../../matching/trip-results';
import { focusIonButton } from '../../../../shared/utils/lost-focus.util';
import { DelayOptions } from '../delay-options/delay-options';
import { DELAY_REFRESH_MS } from '../delay-refresh';
import { injectPendingReplacement } from '../pending-replacement';

// Ciclo de vuelta del gemelo (PR B2): si el gemelo avisó de que el conductor
// llega tarde, el pasajero que aún no ha subido ve el aviso y, con «Ver
// opciones», qué puede hacer (delay-options): esperar, pedir plaza en otro
// viaje sin soltar la suya (16/12/2026) o dejar este sin penalización
export { DELAY_REFRESH_MS } from '../delay-refresh';

@Component({
  selector: 'app-driver-delay-notice',
  imports: [IonButton, IonModal, TranslocoPipe, DelayOptions],
  templateUrl: './driver-delay-notice.html',
  // Sin caja propia: el aviso y la tarjeta del viaje (ng-content) son piezas
  // de la columna, con su hueco. Sin aviso, cada output sigue en la página
  // (para que el lector anuncie cuando aparece) pero fuera del flujo: si no,
  // la columna lo contaba como un hueco más
  styles: `
    :host {
      display: contents;
    }

    .driver-delay-notice:not(:has(.notice)) {
      position: absolute;
    }
  `,
})
export class DriverDelayNotice {
  private readonly requests = inject(SeatRequestsService);

  readonly request = input.required<SeatRequest>();
  readonly trip = input.required<Trip>();
  // En la hoja del viaje en curso (móvil) las opciones las pone la página en
  // la propia hoja: «Ver opciones» se lo pide. Si no, se abren en una ventana
  readonly isOptionsInSheet = input(false);
  readonly optionsRequested = output<void>();
  // Ha dejado el viaje desde las opciones: su plaza ya está libre
  readonly left = output<SeatRequest>();
  readonly isOptionsOpen = signal(false);
  private readonly optionsButton = viewChild('optionsButton', { read: ElementRef });
  private readonly optionsModal = viewChild(IonModal);
  private readonly injector = inject(Injector);

  // Solo se pregunta con la plaza aceptada, sin subir y el viaje en curso
  private readonly watchedRequestId = computed(() => {
    const request = this.request();
    const isWaiting =
      request.status === 'accepted' && !request.boardedAt && this.trip().status === 'in_progress';
    return isWaiting ? request.id : undefined;
  });
  private readonly delay = resource({
    params: () => this.watchedRequestId(),
    loader: ({ params }) => this.requests.driverDelay(params),
  });
  readonly canLeave = computed(() => this.delay.hasValue() && this.delay.value().canLeave);
  // Si no se ha podido comprobar, se dice (y se puede reintentar) en vez de
  // esconder el aviso
  readonly hasCheckFailed = computed(() => this.delay.status() === 'error');
  readonly driverName = computed(() => getFirstName(this.trip().driver.name));
  // Si ya ha pedido plaza en otro viaje, el aviso lo dice
  readonly pending = injectPendingReplacement(this.request, this.canLeave);
  protected readonly formatTime = formatTime;
  protected readonly firstName = getFirstName;

  constructor() {
    effect((onCleanup) => {
      if (this.watchedRequestId() === undefined) {
        return;
      }
      const timer = setInterval(() => this.delay.reload(), DELAY_REFRESH_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  handleOptions(): void {
    if (this.isOptionsInSheet()) {
      this.optionsRequested.emit();
      return;
    }
    this.isOptionsOpen.set(true);
  }

  // Al cerrar la ventana, el foco vuelve a «Opciones» (WCAG 2.4.3). Se cierra
  // también a mano: si cierra para ir a otra pantalla (un viaje, Resultados),
  // la página se va antes de que Angular repinte y [isOpen] no llegaba a
  // cerrarla (se quedaba abierta encima de Resultados)
  handleOptionsClosed(): void {
    if (!this.isOptionsOpen()) {
      return;
    }
    this.isOptionsOpen.set(false);
    void this.optionsModal()?.dismiss();
    this.focusOptionsButton();
  }

  handleLeft(request: SeatRequest): void {
    this.isOptionsOpen.set(false);
    void this.optionsModal()?.dismiss();
    this.left.emit(request);
  }

  focusOptionsButton(): void {
    afterNextRender(() => focusIonButton(() => this.optionsButton()?.nativeElement), {
      injector: this.injector,
    });
  }

  handleRetry(): void {
    this.delay.reload();
  }
}
