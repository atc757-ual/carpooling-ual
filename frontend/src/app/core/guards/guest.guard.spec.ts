import { setUpGuardTest } from './guard-testing';
import { guestGuard } from './guest.guard';

describe('guestGuard', () => {
  let guard: ReturnType<typeof setUpGuardTest>;

  beforeEach(() => {
    guard = setUpGuardTest();
  });

  it('lets a guest in', () => {
    expect(guard.run(guestGuard)).toBe(true);
  });

  it('sends a logged-in user to the home page', () => {
    guard.logIn('passenger');

    expect(guard.run(guestGuard)).toBe('/tabs');
  });

  // La sesión guardada sin poder comprobarla: no es un invitado hasta saberlo
  it('waits for the saved session before letting a guest in', async () => {
    guard.loseServer(true);

    expect(await guard.runAsync(guestGuard)).toBe('/tabs');
  });

  it('lets a guest in when the saved session is no longer valid', async () => {
    guard.loseServer(false);

    expect(await guard.runAsync(guestGuard)).toBe(true);
  });
});
