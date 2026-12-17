import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiError } from '../../models/api-error.model';
import { AuthService } from '../auth/auth.service';
import { MyTripsChangesService } from '../trips/my-trips-changes.service';
import { DriverDelay } from '../../models/driver-delay.model';
import { RelocationOptions } from '../../models/relocation.model';
import { SeatRequest } from '../../models/seat-request.model';

// Dónde le recogen: su punto o, si el conductor recoge en paradas, la parada
export interface SeatRequestPickup {
  direction: 'to-campus' | 'from-campus';
  location?: { type: 'Point'; coordinates: [number, number] };
  name?: string;
  stopId?: string;
  // Al volver del campus, dónde se baja
  dropoff?: { location: { type: 'Point'; coordinates: [number, number] }; name: string };
}

// Al pedir plaza: dónde le recogen y, si busca otro viaje porque el suyo
// llega tarde, la plaza que conserva hasta que le acepten la nueva
export interface SeatRequestOptions {
  pickup?: SeatRequestPickup;
  replacesRequestId?: string;
}

// Como mucho una página: un pasajero tiene pocas solicitudes a la vez
const MY_REQUESTS_LIMIT = 100;

// Solicitudes de plaza del pasajero (RF-08): pedir, ver las suyas y cancelar.
// Lanza ApiError (ver shared/utils/error-message.util.ts)
@Injectable({ providedIn: 'root' })
export class SeatRequestsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly myTripsChanges = inject(MyTripsChangesService);
  private readonly apiUrl = environment.apiUrl;

  request(
    tripId: string,
    seats: number,
    { pickup, replacesRequestId }: SeatRequestOptions = {},
  ): Promise<SeatRequest> {
    return this.changing(
      this.http.post<SeatRequest>(`${this.apiUrl}/trips/${tripId}/requests`, {
        seats,
        ...(replacesRequestId && { replacesRequestId }),
        ...(pickup && {
          direction: pickup.direction,
          pickupLocation: pickup.location,
          pickupName: pickup.name,
          stopId: pickup.stopId,
          dropoffLocation: pickup.dropoff?.location,
          dropoffName: pickup.dropoff?.name,
        }),
      }),
    );
  }

  // Mis solicitudes, las más recientes primero
  listMine(): Promise<SeatRequest[]> {
    return this.call(
      this.http.get<SeatRequest[]>(`${this.apiUrl}/users/me/requests`, {
        params: { limit: MY_REQUESTS_LIMIT },
      }),
    );
  }

  // Una de mis solicitudes por su id. Si no es del usuario (p. ej. el
  // conductor del viaje), como si no existiera (REQUEST_NOT_FOUND)
  async getMine(requestId: string): Promise<SeatRequest> {
    const request = await this.call(
      this.http.get<SeatRequest>(`${this.apiUrl}/requests/${requestId}`),
    );
    if (request.passenger.id !== this.auth.currentUser()?.id) {
      throw new ApiError('REQUEST_NOT_FOUND', 404);
    }
    return request;
  }

  cancel(requestId: string): Promise<SeatRequest> {
    return this.changing(
      this.http.post<SeatRequest>(`${this.apiUrl}/requests/${requestId}/cancel`, null),
    );
  }

  // Tras la cancelación del conductor: los viajes como el suyo, con el que
  // encaja al 100 % aparte (solo consulta: la plaza la pide él)
  relocationOptions(requestId: string): Promise<RelocationOptions> {
    return this.call(
      this.http.get<RelocationOptions>(`${this.apiUrl}/requests/${requestId}/relocation-options`),
    );
  }

  // Si puede dejar el viaje porque el gemelo avisó de que su conductor llega
  // tarde (sin penalización y con la reubicación)
  driverDelay(requestId: string): Promise<DriverDelay> {
    return this.call(
      this.http.get<DriverDelay>(`${this.apiUrl}/requests/${requestId}/driver-delay`),
    );
  }

  leaveDelayed(requestId: string): Promise<SeatRequest> {
    return this.changing(
      this.http.post<SeatRequest>(`${this.apiUrl}/requests/${requestId}/leave-delayed`, null),
    );
  }

  // «He llegado»: el pasajero cierra su plaza (vale lo primero que llegue,
  // esto o el «Ha bajado» del conductor)
  arrive(requestId: string): Promise<SeatRequest> {
    return this.changing(
      this.http.post<SeatRequest>(`${this.apiUrl}/requests/${requestId}/arrive`, null),
    );
  }

  // Tras un cambio en los viajes del usuario, el aviso (solo si sale bien)
  private async changing<T>(response: Observable<T>): Promise<T> {
    const result = await this.call(response);
    this.myTripsChanges.notify();
    return result;
  }

  private async call<T>(response: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(response);
    } catch (error) {
      throw ApiError.fromHttpError(error);
    }
  }
}
