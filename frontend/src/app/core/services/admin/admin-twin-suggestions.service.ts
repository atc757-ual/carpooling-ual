import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  TwinSuggestion,
  TwinSuggestionPage,
  TwinSuggestionStatus,
} from '../../models/admin-twin-suggestion.model';
import { ApiError } from '../../models/api-error.model';

// Sugerencias del gemelo para el panel. Lanza ApiError (ver
// shared/utils/error-message.util.ts)
@Injectable({ providedIn: 'root' })
export class AdminTwinSuggestionsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/admin/twin-suggestions`;

  // Las sugerencias, la más reciente primero; con un estado, solo esas
  async list(page: {
    offset: number;
    limit: number;
    status?: TwinSuggestionStatus;
  }): Promise<TwinSuggestionPage> {
    let params = new HttpParams().set('offset', page.offset).set('limit', page.limit);
    if (page.status) {
      params = params.set('status', page.status);
    }
    const response = await this.call(
      this.http.get<TwinSuggestion[]>(this.url, { params, observe: 'response' }),
    );
    const items = response.body ?? [];
    return { items, total: Number(response.headers.get('X-Total-Count') ?? items.length) };
  }

  accept(id: string): Promise<TwinSuggestion> {
    return this.call(this.http.post<TwinSuggestion>(`${this.url}/${id}/accept`, null));
  }

  dismiss(id: string): Promise<TwinSuggestion> {
    return this.call(this.http.post<TwinSuggestion>(`${this.url}/${id}/dismiss`, null));
  }

  private async call<T>(request: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (error) {
      throw ApiError.fromHttpError(error);
    }
  }
}
