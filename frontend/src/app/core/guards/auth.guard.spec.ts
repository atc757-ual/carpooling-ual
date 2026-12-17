import { authGuard } from './auth.guard';
import { setUpGuardTest } from './guard-testing';

describe('authGuard', () => {
  let guard: ReturnType<typeof setUpGuardTest>;

  beforeEach(() => {
    guard = setUpGuardTest();
  });

  it('lets a logged-in user in', () => {
    guard.logIn('passenger');

    expect(guard.run(authGuard)).toBe(true);
  });

  it('sends a guest to the login, remembering the requested page', () => {
    expect(guard.run(authGuard)).toBe('/auth/login?returnUrl=%2Ftrips%2Fnew');
  });

  it('sends a guest opening the app to the welcome screen', () => {
    expect(guard.run(authGuard, '/tabs')).toBe('/auth/welcome');
  });

  // /tabs redirige a Publicar antes de pasar por el guard
  it('sends a guest landing on Publicar to the welcome screen', () => {
    expect(guard.run(authGuard, '/tabs/publish')).toBe('/auth/welcome');
    // Inicio, la pestaña de entrada
    expect(guard.run(authGuard, '/tabs/live')).toBe('/auth/welcome');
  });

  // Sin servidor al abrir la app: la ventana «Sin conexión», no la bienvenida
  it('waits for the saved session when the server does not answer', async () => {
    guard.loseServer(true);

    expect(await guard.runAsync(authGuard, '/tabs/search')).toBe(true);
  });

  it('sends to the welcome screen when the saved session is no longer valid', async () => {
    guard.loseServer(false);

    expect(await guard.runAsync(authGuard, '/tabs/search')).toBe('/auth/welcome');
  });
});
