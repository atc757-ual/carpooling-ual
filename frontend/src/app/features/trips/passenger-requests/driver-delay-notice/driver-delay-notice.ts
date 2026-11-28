import { Component, computed, inject, input, output, resource, signal } from '@angular/core';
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

// Ciclo de vuelta del gemelo (PR B2): si el gemelo avisó de que el conductor
// llega tarde, el pasajero que aún no ha subido puede dejar el viaje sin
// penalización; después le sale la tarjeta de reubicación
@Component({
  selector: 'app-driver-delay-notice',
  imports: [IonButton, IonSpinner, TranslocoPipe],
  templateUrl: './driver-delay-notice.html',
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
  readonly driverName = computed(() => getFirstName(this.trip().driver.name));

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
