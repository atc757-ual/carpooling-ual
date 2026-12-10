import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../../models/api-error.model';
import { AdminTwinSuggestionsService } from './admin-twin-suggestions.service';

describe('AdminTwinSuggestionsService', () => {
  let service: AdminTwinSuggestionsService;
  let http: HttpTestingController;
  const base = '/api/admin/twin-suggestions';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AdminTwinSuggestionsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the suggestions, all or by status, with their total', async () => {
    const all = service.list({ offset: 0, limit: 50 });
    http
      .expectOne(`${base}?offset=0&limit=50`)
      .flush([{ id: 's1' }], { headers: { 'X-Total-Count': '3' } });
    expect(await all).toEqual({ items: [{ id: 's1' }], total: 3 });

    const pending = service.list({ offset: 0, limit: 10, status: 'pending' });
    http.expectOne(`${base}?offset=0&limit=10&status=pending`).flush([]);
    expect(await pending).toEqual({ items: [], total: 0 });
  });

  it('accepts and dismisses a suggestion', async () => {
    const accepted = service.accept('s1');
    const acceptRequest = http.expectOne(`${base}/s1/accept`);
    expect(acceptRequest.request.method).toBe('POST');
    acceptRequest.flush({ id: 's1', status: 'accepted' });
    expect(await accepted).toMatchObject({ status: 'accepted' });

    const dismissed = service.dismiss('s2');
    http.expectOne(`${base}/s2/dismiss`).flush({ id: 's2', status: 'dismissed' });
    expect(await dismissed).toMatchObject({ status: 'dismissed' });
  });

  it('turns HTTP errors into ApiError', async () => {
    const accepted = service.accept('s1');
    http
      .expectOne(`${base}/s1/accept`)
      .flush(
        { code: 'TWIN_SUGGESTION_NOT_PENDING', status: '409' },
        { status: 409, statusText: 'Conflict' },
      );
    await expect(accepted).rejects.toBeInstanceOf(ApiError);
  });
});
