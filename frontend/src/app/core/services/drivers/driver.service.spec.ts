import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../../models/api-error.model';
import { PublishTripRequest } from '../../models/driver.model';
import { AuthService } from '../auth/auth.service';
import { MyTripsChangesService } from '../trips/my-trips-changes.service';
import { DriverService } from './driver.service';

const TRIP: PublishTripRequest = {
  vehicleId: 'v1',
  origin: { type: 'Point', coordinates: [-2.6, 36.76] },
  destination: { type: 'Point', coordinates: [-2.4045, 36.8322] },
  departureAt: '2026-10-28T06:40:00.000Z',
  offeredSeats: 2,
  pickupMode: 'on_route',
  maxDetourM: 500,
  originName: 'Roquetas de Mar',
  destinationName: 'Campus UAL · Parking P1',
};

describe('DriverService', () => {
  let driver: DriverService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'me' }) } },
      ],
    });
    driver = TestBed.inject(DriverService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('gets driver status', async () => {
    const status = driver.getStatus();
    const request = http.expectOne('/api/users/me/driver-status');
    expect(request.request.method).toBe('GET');
    request.flush({ hasLicenseDeclared: true, vehiclesCount: 1 });

    expect(await status).toEqual({ hasLicenseDeclared: true, vehiclesCount: 1 });
  });

  it('lists vehicles', async () => {
    const vehicles = driver.listVehicles();
    const request = http.expectOne('/api/vehicles');
    expect(request.request.method).toBe('GET');
    request.flush([{ id: 'v1' }]);

    expect(await vehicles).toEqual([{ id: 'v1' }]);
  });

  it('deactivates a vehicle', async () => {
    const deactivated = driver.deactivateVehicle('v1');
    const request = http.expectOne('/api/vehicles/v1');
    expect(request.request.method).toBe('DELETE');
    request.flush(null);

    await expect(deactivated).resolves.toBeUndefined();
  });

  it('lists the upcoming trips of a vehicle and moves trips to another one', async () => {
    const listed = driver.listVehicleUpcomingTrips('v1');
    const listRequest = http.expectOne((req) => req.url === '/api/vehicles/v1/upcoming-trips');
    expect(listRequest.request.params.get('limit')).toBe('100');
    listRequest.flush([{ id: 't1' }]);
    await expect(listed).resolves.toEqual([{ id: 't1' }]);

    const changed = driver.changeTripsVehicle(['t1'], 'v2');
    const changeRequest = http.expectOne('/api/trips/vehicle-changes');
    expect(changeRequest.request.method).toBe('POST');
    expect(changeRequest.request.body).toEqual({ tripIds: ['t1'], vehicleId: 'v2' });
    changeRequest.flush([{ id: 't1', vehicleId: 'v2' }]);
    await expect(changed).resolves.toEqual([{ id: 't1', vehicleId: 'v2' }]);
  });

  // El coche de la navegación depende de estos cambios: avisan al salir bien
  it('tells that the trips changed after publishing, cancelling, starting or finishing, not on errors', async () => {
    const version = TestBed.inject(MyTripsChangesService).version;
    const calls: [Promise<unknown>, string][] = [
      [driver.publishTrip(TRIP), '/api/trips'],
      [driver.cancelTrip('t1'), '/api/trips/t1/cancel'],
      [driver.startTrip('t2'), '/api/trips/t2/start'],
      [driver.finishTrip('t3'), '/api/trips/t3/finish'],
    ];
    for (const [call, url] of calls) {
      http.expectOne(url).flush({ id: 't' });
      await call;
    }
    expect(version()).toBe(4);

    const failed = driver.cancelTrip('t4');
    http
      .expectOne('/api/trips/t4/cancel')
      .flush({ code: 'TRIP_NOT_FOUND' }, { status: 404, statusText: 'Not Found' });
    await expect(failed).rejects.toBeInstanceOf(ApiError);
    expect(version()).toBe(4);
  });

  it('tells that the trips changed after the driver decides, moves trips or handles a passenger, not on errors', async () => {
    const version = TestBed.inject(MyTripsChangesService).version;
    const calls: [() => Promise<unknown>, string][] = [
      [() => driver.changeTripsVehicle(['t1'], 'v2'), '/api/trips/vehicle-changes'],
      [() => driver.decideRequest('r1', 'accept'), '/api/requests/r1/accept'],
      [() => driver.boardPassenger('r1', '1234'), '/api/requests/r1/board'],
      [() => driver.dropOffPassenger('r1'), '/api/requests/r1/drop-off'],
      [() => driver.markNoShow('r2'), '/api/requests/r2/no-show'],
    ];
    for (const [call, url] of calls) {
      const before = version();
      const done = call();
      http.expectOne(url).flush({ id: 'x' });
      await done;
      expect(version()).toBe(before + 1);

      const failed = call();
      http
        .expectOne(url)
        .flush({ code: 'REQUEST_NOT_FOUND' }, { status: 404, statusText: 'Not Found' });
      await expect(failed).rejects.toBeInstanceOf(ApiError);
      expect(version()).toBe(before + 1);
    }
  });

  it('starts and finishes a trip', async () => {
    const started = driver.startTrip('t1');
    const startRequest = http.expectOne('/api/trips/t1/start');
    expect(startRequest.request.method).toBe('POST');
    startRequest.flush({ id: 't1', status: 'in_progress' });

    const finished = driver.finishTrip('t1');
    const finishRequest = http.expectOne('/api/trips/t1/finish');
    expect(finishRequest.request.method).toBe('POST');
    finishRequest.flush({ id: 't1', status: 'finished' });

    expect(await started).toEqual({ id: 't1', status: 'in_progress' });
    expect(await finished).toEqual({ id: 't1', status: 'finished' });
  });

  it('gets publishing status and cancels a trip', async () => {
    const status = driver.getPublishingStatus();
    const statusRequest = http.expectOne('/api/users/me/publishing-status');
    expect(statusRequest.request.method).toBe('GET');
    statusRequest.flush({ lateCancellations: 2, publishingSuspendedUntil: null });

    const cancellation = driver.cancelTrip('t1');
    const cancelRequest = http.expectOne('/api/trips/t1/cancel');
    expect(cancelRequest.request.method).toBe('POST');
    expect(cancelRequest.request.body).toBeNull();
    cancelRequest.flush({ id: 't1', status: 'cancelled' });

    await expect(status).resolves.toEqual({
      lateCancellations: 2,
      publishingSuspendedUntil: null,
    });
    await expect(cancellation).resolves.toEqual({ id: 't1', status: 'cancelled' });
  });

  it('registers a vehicle and accepts the declaration', async () => {
    const vehicle = driver.registerVehicle({
      plate: '1234BCD',

      plateCountry: 'ES',
      capacity: 3,
      brand: 'Seat',
      model: 'Ibiza',
      color: 'blue',
      engine: 'hybrid',
      declarationVersion: '1.0',
    });
    const request = http.expectOne('/api/vehicles');
    expect(request.request.method).toBe('POST');
    request.flush({ id: 'v1' });
    const declaration = driver.acceptDeclaration();
    const declarationRequest = http.expectOne('/api/users/me/driver-declaration');
    expect(declarationRequest.request.method).toBe('PUT');
    declarationRequest.flush({ hasLicenseDeclared: true });

    expect(await vehicle).toEqual({ id: 'v1' });
    expect(await declaration).toEqual({ hasLicenseDeclared: true });
  });

  it('accepts the declaration of one vehicle with PUT', async () => {
    const accepted = driver.acceptVehicleDeclaration('v1');
    const request = http.expectOne('/api/vehicles/v1/declaration');
    expect(request.request.method).toBe('PUT');
    request.flush({ id: 'v1', isDeclared: true });

    expect(await accepted).toEqual({ id: 'v1', isDeclared: true });
  });

  it('edits a vehicle with PATCH', async () => {
    const updated = driver.updateVehicle('v1', { color: 'red' });
    const request = http.expectOne('/api/vehicles/v1');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ color: 'red' });
    request.flush({ id: 'v1', color: 'red' });

    expect(await updated).toEqual({ id: 'v1', color: 'red' });
  });

  it('gets one of my trips by its id, and not a trip of someone else', async () => {
    const mine = driver.getMyTrip('t1');
    http.expectOne('/api/trips/t1').flush({ id: 't1', driver: { id: 'me' } });
    expect(await mine).toEqual({ id: 't1', driver: { id: 'me' } });

    const other = driver.getMyTrip('t2');
    http.expectOne('/api/trips/t2').flush({ id: 't2', driver: { id: 'someone' } });
    await expect(other).rejects.toMatchObject({ code: 'TRIP_NOT_FOUND', status: 404 });
  });

  it('lists the requests of a trip and decides one', async () => {
    const requests = driver.listTripRequests('t1');
    http.expectOne('/api/trips/t1/requests').flush([{ id: 'r1' }]);
    const accepted = driver.decideRequest('r1', 'accept');
    const decision = http.expectOne('/api/requests/r1/accept');
    expect(decision.request.method).toBe('POST');
    decision.flush({ id: 'r1', status: 'accepted' });

    expect(await requests).toEqual([{ id: 'r1' }]);
    expect(await accepted).toEqual({ id: 'r1', status: 'accepted' });
  });

  it('boards a passenger and marks no-show', async () => {
    const boardedPromise = driver.boardPassenger('r1', '4821');
    const boardReq = http.expectOne('/api/requests/r1/board');
    expect(boardReq.request.method).toBe('POST');
    expect(boardReq.request.body).toEqual({ code: '4821' });
    boardReq.flush({ id: 'r1', boardedAt: '2026-11-03T10:00:00Z' });

    const noShowPromise = driver.markNoShow('r1');
    const noShowReq = http.expectOne('/api/requests/r1/no-show');
    expect(noShowReq.request.method).toBe('POST');
    expect(noShowReq.request.body).toBeNull();
    noShowReq.flush({ id: 'r1', status: 'cancelled', rejectionReason: 'no_show' });

    expect(await boardedPromise).toEqual({ id: 'r1', boardedAt: '2026-11-03T10:00:00Z' });
    expect(await noShowPromise).toEqual({
      id: 'r1',
      status: 'cancelled',
      rejectionReason: 'no_show',
    });
  });

  it('publishes a trip and turns API errors into ApiError', async () => {
    const published = driver.publishTrip(TRIP);
    const request = http.expectOne('/api/trips');
    expect(request.request.body).toEqual(TRIP);
    request.flush(
      { '@type': 'Error', code: 'DEPARTURE_IN_THE_PAST', status: '400' },
      { status: 400, statusText: 'Bad Request' },
    );

    await expect(published).rejects.toBeInstanceOf(ApiError);
  });
});
