import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../../models/api-error.model';
import { AuthService } from '../auth/auth.service';
import { MyTripsChangesService } from '../trips/my-trips-changes.service';
import { SeatRequestsService } from './seat-requests.service';

describe('SeatRequestsService', () => {
  let requests: SeatRequestsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'me' }) } },
      ],
    });
    requests = TestBed.inject(SeatRequestsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests the seats of a trip', async () => {
    const created = requests.request('t1', 2);
    const request = http.expectOne('/api/trips/t1/requests');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ seats: 2 });
    request.flush({ id: 'r1', status: 'pending' });

    expect(await created).toEqual({ id: 'r1', status: 'pending' });
  });

  it('requests a seat replacing the delayed one, which it keeps until accepted', async () => {
    const created = requests.request('t2', 1, { replacesRequestId: 'r1' });
    const request = http.expectOne('/api/trips/t2/requests');
    expect(request.request.body).toEqual({ seats: 1, replacesRequestId: 'r1' });
    request.flush({ id: 'r2', status: 'pending', replacesRequestId: 'r1' });

    expect(await created).toEqual({ id: 'r2', status: 'pending', replacesRequestId: 'r1' });
  });

  it('gets the other trips for a request whose driver cancelled', async () => {
    const options = requests.relocationOptions('r1');
    const body = { exactMatch: null, matches: [], sameDayMatches: [] };
    http.expectOne({ method: 'GET', url: '/api/requests/r1/relocation-options' }).flush(body);

    expect(await options).toEqual(body);
  });

  it('asks whether the passenger can leave because the driver is late, and leaves', async () => {
    const delay = requests.driverDelay('r1');
    http
      .expectOne({ method: 'GET', url: '/api/requests/r1/driver-delay' })
      .flush({ canLeave: true });
    const left = requests.leaveDelayed('r1');
    http
      .expectOne({ method: 'POST', url: '/api/requests/r1/leave-delayed' })
      .flush({ id: 'r1', status: 'cancelled' });

    expect(await delay).toEqual({ canLeave: true });
    expect(await left).toEqual({ id: 'r1', status: 'cancelled' });
  });

  it('gets one of my requests by its id, and not a request of someone else', async () => {
    const mine = requests.getMine('r1');
    http.expectOne('/api/requests/r1').flush({ id: 'r1', passenger: { id: 'me' } });
    expect(await mine).toEqual({ id: 'r1', passenger: { id: 'me' } });

    const other = requests.getMine('r2');
    http.expectOne('/api/requests/r2').flush({ id: 'r2', passenger: { id: 'someone' } });
    await expect(other).rejects.toMatchObject({ code: 'REQUEST_NOT_FOUND', status: 404 });
  });

  it('lists my requests and cancels one', async () => {
    const mine = requests.listMine();
    http.expectOne('/api/users/me/requests?limit=100').flush([{ id: 'r1' }]);
    const cancelled = requests.cancel('r1');
    const cancel = http.expectOne('/api/requests/r1/cancel');
    expect(cancel.request.method).toBe('POST');
    cancel.flush({ id: 'r1', status: 'cancelled' });

    expect(await mine).toEqual([{ id: 'r1' }]);
    expect(await cancelled).toEqual({ id: 'r1', status: 'cancelled' });
  });

  // Pedir, dejar o cerrar una plaza cambia el próximo viaje; consultar, no
  it('tells that the trips changed after requesting, cancelling, leaving or arriving', async () => {
    const version = TestBed.inject(MyTripsChangesService).version;
    const calls: [Promise<unknown>, string][] = [
      [requests.request('t1', 1), '/api/trips/t1/requests'],
      [requests.cancel('r1'), '/api/requests/r1/cancel'],
      [requests.leaveDelayed('r2'), '/api/requests/r2/leave-delayed'],
      [requests.arrive('r3'), '/api/requests/r3/arrive'],
    ];
    for (const [call, url] of calls) {
      http.expectOne(url).flush({ id: 'r' });
      await call;
    }
    expect(version()).toBe(4);

    const mine = requests.listMine();
    http.expectOne('/api/users/me/requests?limit=100').flush([]);
    await mine;
    expect(version()).toBe(4);
  });

  it('turns API errors into ApiError', async () => {
    const created = requests.request('t1', 1);
    http
      .expectOne('/api/trips/t1/requests')
      .flush(
        { '@type': 'Error', code: 'TRIP_FULL', status: '409' },
        { status: 409, statusText: 'Conflict' },
      );

    await expect(created).rejects.toBeInstanceOf(ApiError);
  });
});
