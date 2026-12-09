import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ApiError } from '../../models/api-error.model';
import { SharedTrip } from '../../models/trip-share.model';
import { PreferencesPlugin } from '../../plugins/preferences-plugin';
import { TripLiveShareService } from './trip-live-share.service';
import { TripShareService } from './trip-share.service';

const TOKEN = 'a'.repeat(43);

describe('TripLiveShareService', () => {
  let service: TripLiveShareService;
  let http: HttpTestingController;
  const preferences = {
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const tripShare = { share: vi.fn().mockResolvedValue('shared') };
  const CONTENT = { title: 'Mi viaje', text: 'Voy al campus' };
  const SENT = `https://app/seguir/${'b'.repeat(43)}`;

  // Deja que el servicio llegue a la siguiente petición HTTP
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  function flushCreated(): void {
    const request = http.expectOne('/api/trips/t1/share');
    expect(request.request.method).toBe('POST');
    request.flush({ id: 's1', tripId: 't1', token: TOKEN, url: `/seguir/${TOKEN}` });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PreferencesPlugin, useValue: preferences },
        { provide: TripShareService, useValue: tripShare },
      ],
    });
    service = TestBed.inject(TripLiveShareService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('creates the link the first time and remembers its full address', async () => {
    preferences.get.mockResolvedValue(null);

    const result = service.shareTrip({ tripId: 't1', ...CONTENT });
    await settle();
    flushCreated();
    await result;

    const url = `${globalThis.location.origin}/seguir/${TOKEN}`;
    expect(preferences.set).toHaveBeenCalledWith('trip-live-share:t1', url);
    expect(tripShare.share).toHaveBeenCalledWith({ ...CONTENT, url });
  });

  it('sends the same link again while it still works', async () => {
    preferences.get.mockResolvedValue(SENT);

    const result = service.shareTrip({ tripId: 't1', ...CONTENT });
    await settle();
    http.expectOne(`/api/shares/${'b'.repeat(43)}`).flush({ id: 's1' });
    await result;

    http.expectNone('/api/trips/t1/share');
    expect(preferences.get).toHaveBeenCalledWith('trip-live-share:t1');
    expect(tripShare.share).toHaveBeenCalledWith({ ...CONTENT, url: SENT });
  });

  it('creates another link when the remembered one no longer works', async () => {
    preferences.get.mockResolvedValue(SENT);

    const result = service.shareTrip({ tripId: 't1', ...CONTENT });
    await settle();
    http
      .expectOne(`/api/shares/${'b'.repeat(43)}`)
      .flush(
        { '@type': 'Error', code: 'SHARE_NOT_FOUND', reason: 'x', message: 'x', status: '404' },
        { status: 404, statusText: 'Not Found' },
      );
    await settle();
    flushCreated();
    await result;

    expect(tripShare.share).toHaveBeenCalledWith({
      ...CONTENT,
      url: `${globalThis.location.origin}/seguir/${TOKEN}`,
    });
  });

  it('shares only the text without a trip or when the API fails', async () => {
    await service.shareTrip({ tripId: null, ...CONTENT });
    expect(tripShare.share).toHaveBeenLastCalledWith({ ...CONTENT, url: undefined });

    preferences.get.mockResolvedValue(null);
    const result = service.shareTrip({ tripId: 't1', ...CONTENT });
    await settle();
    http
      .expectOne('/api/trips/t1/share')
      .flush(
        { '@type': 'Error', code: 'SHARE_NOT_ALLOWED', reason: 'x', message: 'x', status: '409' },
        { status: 409, statusText: 'Conflict' },
      );
    await result;

    expect(tripShare.share).toHaveBeenLastCalledWith({ ...CONTENT, url: undefined });
  });

  it('does not hide unexpected errors', async () => {
    preferences.get.mockRejectedValue(new Error('storage broken'));

    await expect(service.shareTrip({ tripId: 't1', ...CONTENT })).rejects.toThrow('storage broken');
    expect(tripShare.share).not.toHaveBeenCalled();
  });

  it('gets the shared trip', async () => {
    const shared = { id: 's1', tripStatus: 'confirmed' } as SharedTrip;
    const result = service.getShared(TOKEN);
    http.expectOne(`/api/shares/${TOKEN}`).flush(shared);

    await expect(result).resolves.toEqual(shared);
  });

  it('converts API errors to ApiError', async () => {
    const result = service.getShared(TOKEN);
    http
      .expectOne(`/api/shares/${TOKEN}`)
      .flush(
        { '@type': 'Error', code: 'SHARE_NOT_FOUND', reason: 'x', message: 'x', status: '404' },
        { status: 404, statusText: 'Not Found' },
      );

    await expect(result).rejects.toMatchObject({ code: 'SHARE_NOT_FOUND' });
    await expect(result).rejects.toBeInstanceOf(ApiError);
  });
});
