import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { isNgrokApi, NGROK_SKIP_WARNING_HEADER, ngrokInterceptor } from './ngrok.interceptor';

const NGROK_API = 'https://skydiver-splashed-snugness.ngrok-free.dev/api';

describe('isNgrokApi', () => {
  it('tells an API behind ngrok from the others', () => {
    expect(isNgrokApi(NGROK_API)).toBe(true);
    expect(isNgrokApi('https://demo.ngrok.app/api')).toBe(true);
    expect(isNgrokApi('/api')).toBe(false);
    expect(isNgrokApi('http://localhost:3000/api')).toBe(false);
    expect(isNgrokApi('https://carpooling.ual.es/api')).toBe(false);
  });
});

describe('ngrokInterceptor', () => {
  const originalApiUrl = environment.apiUrl;
  let http: HttpClient;
  let controller: HttpTestingController;

  function setUp(apiUrl: string): void {
    environment.apiUrl = apiUrl;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([ngrokInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  }

  afterEach(() => {
    controller.verify();
    environment.apiUrl = originalApiUrl;
  });

  it('skips the ngrok warning page on the API of the APK', async () => {
    setUp(NGROK_API);

    const response = firstValueFrom(http.get(`${NGROK_API}/settings`));
    const request = controller.expectOne(`${NGROK_API}/settings`);
    request.flush({});
    await response;

    expect(request.request.headers.get(NGROK_SKIP_WARNING_HEADER)).toBe('true');
  });

  it('leaves the web as it is (relative API) and other hosts alone', async () => {
    setUp('/api');

    const api = firstValueFrom(http.get('/api/settings'));
    const apiRequest = controller.expectOne('/api/settings');
    apiRequest.flush({});
    await api;
    const tiles = firstValueFrom(http.get('https://tile.openstreetmap.org/1/1/1.png'));
    const tilesRequest = controller.expectOne('https://tile.openstreetmap.org/1/1/1.png');
    tilesRequest.flush({});
    await tiles;

    expect(apiRequest.request.headers.has(NGROK_SKIP_WARNING_HEADER)).toBe(false);
    expect(tilesRequest.request.headers.has(NGROK_SKIP_WARNING_HEADER)).toBe(false);
  });
});
