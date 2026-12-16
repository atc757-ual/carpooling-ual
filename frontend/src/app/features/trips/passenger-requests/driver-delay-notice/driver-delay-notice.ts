import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import { IonButton, IonSpinner } from '@ionic/angular';
import { translate, TranslocoPipe } from '@jsverse/transloco';
import { ApiError } from '../../../../core/models/api-error.model';
import { Trip } from '../../../../core/models/driver.model';
import { SeatRequest } from '../../../../core/models/seat-request.model';
import { SeatRequestsService } from '../../../../core/services/requests/seat-requests.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { getFirstName } from '../../../matching/trip-driver/trip-driver';
import { DelayAlternatives } from '../delay-alternatives/delay-alternatives';
import { DELAY_REFRESH_MS } from '../delay-refresh';

// Ciclo de vuelta del gemelo (PR B2): si el gemelo avisó de que el conductor
// llega tarde, el pasajero que aún no ha subido puede buscar otro viaje sin
// soltar su plaza (16/12/2026) o dejar este sin penalización; después le sale
// la tarjeta de reubicación
export { DELAY_REFRESH_MS } from '../delay-refresh';

@Component({
  selector: 'app-driver-delay-notice',
  imports: [IonButton, IonSpinner, TranslocoPipe, DelayAlternatives],
  templateUrl: './driver-delay-notice.html',
  // Sin aviso, sus dos output siguen en la página (para que el lector anuncie
  // cuando aparece) pero fuera del flujo: si no, la columna los contaba como un
  // hueco más y su primera tarjeta bajaba 16px
  styles: `
    :host(:not(:has(.notice))) {
      position: absolute;
    }
  `,
})
export class DriverDelayNotice {
  private readonly requests = inject(SeatRequestsService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  readonly request = input.required<SeatRequest>();
  readonly trip = input.required<Trip>();
  readonly left = output<SeatRequest>();
  readonly isLeaving = signal(false);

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

  constructor() {
    effect((onCleanup) => {
      if (this.watchedRequestId() === undefined) {
        return;
      }
      const timer = setInterval(() => this.delay.reload(), DELAY_REFRESH_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  // Le han aceptado otra plaza: la de este viaje ya está libre (el aviso lo
  // da la página, que también se entera por su cuenta)
  handleReplaced(accepted: SeatRequest): void {
    this.left.emit(accepted);
  }

  handleRetry(): void {
    this.delay.reload();
  }

  async handleLeave(): Promise<void> {
    if (this.isLeaving()) {
      return;
    }
    const confirmed = await this.confirm.ask({
      header: translate('request.driverDelay.confirmHeader'),
      message: translate('request.driverDelay.confirmMessage'),
      confirmText: translate('request.driverDelay.confirm'),
      cancelText: translate('request.driverDelay.keep'),
    });
    if (!confirmed) {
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
