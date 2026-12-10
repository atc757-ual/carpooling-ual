import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  DailyPage,
  DailySimulationDay,
  DailySimulationTrip,
} from '../../models/admin-daily-simulation.model';
import { ApiError } from '../../models/api-error.model';

// Historial de la simulación diaria (sintético). Lanza ApiError (ver
// shared/utils/error-message.util.ts)
@Injectable({ providedIn: 'root' })
export class AdminDailySimulationService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/admin/daily-simulation/days`;

  // Los días, el más reciente primero, con el total
  days(page: { offset: number; limit: number }): Promise<DailyPage<DailySimulationDay>> {
    return this.page<DailySimulationDay>(this.url, page);
  }

  day(date: string): Promise<DailySimulationDay> {
    return this.call(this.http.get<DailySimulationDay>(`${this.url}/${date}`));
  }

  // Los viajes del día por hora de salida
  trips(
    date: string,
    page: { offset: number; limit: number },
  ): Promise<DailyPage<DailySimulationTrip>> {
    return this.page<DailySimulationTrip>(`${this.url}/${date}/trips`, page);
  }

  clear(): Promise<void> {
    return this.call(this.http.delete<void>(this.url));
  }

  private async page<T>(
    url: string,
    page: { offset: number; limit: number },
  ): Promise<DailyPage<T>> {
    const params = new HttpParams().set('offset', page.offset).set('limit', page.limit);
    const response = await this.call(this.http.get<T[]>(url, { params, observe: 'response' }));
    const items = response.body ?? [];
    return { items, total: Number(response.headers.get('X-Total-Count') ?? items.length) };
  }

  private async call<T>(request: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (error) {
      throw ApiError.fromHttpError(error);
    }
  }
}
