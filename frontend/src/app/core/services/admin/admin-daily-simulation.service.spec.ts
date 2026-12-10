import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../../models/api-error.model';
import { AdminDailySimulationService } from './admin-daily-simulation.service';

describe('AdminDailySimulationService', () => {
  let service: AdminDailySimulationService;
  let http: HttpTestingController;
  const base = '/api/admin/daily-simulation/days';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AdminDailySimulationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the days, one day and its trips with their totals', async () => {
    const days = service.days({ offset: 0, limit: 100 });
    http
      .expectOne(`${base}?offset=0&limit=100`)
      .flush([{ date: '2026-12-09' }], { headers: { 'X-Total-Count': '6' } });
    expect(await days).toEqual({ items: [{ date: '2026-12-09' }], total: 6 });

    const day = service.day('2026-12-09');
    http.expectOne(`${base}/2026-12-09`).flush({ date: '2026-12-09' });
    expect(await day).toEqual({ date: '2026-12-09' });

    const trips = service.trips('2026-12-09', { offset: 20, limit: 20 });
    http.expectOne(`${base}/2026-12-09/trips?offset=20&limit=20`).flush([{ id: 't1' }]);
    expect(await trips).toEqual({ items: [{ id: 't1' }], total: 1 });
  });

  it('clears the history', async () => {
    const cleared = service.clear();
    const request = http.expectOne(base);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await expect(cleared).resolves.toBeNull();
  });

  it('turns HTTP errors into ApiError', async () => {
    const day = service.day('2026-12-01');
    http
      .expectOne(`${base}/2026-12-01`)
      .flush(
        { code: 'DAILY_SIMULATION_DAY_NOT_FOUND', status: '404' },
        { status: 404, statusText: 'Not Found' },
      );
    await expect(day).rejects.toBeInstanceOf(ApiError);
  });
});
