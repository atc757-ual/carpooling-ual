import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../../users/users.service';
import { LoginAttemptsService } from '../login-attempts.service';
import {
  InvalidTotpCodeError,
  TotpChallengeExpiredError,
  TotpNotEnabledError,
} from './errors/totp.errors';
import { TotpChallenge, TotpLoginService } from './totp-login.service';
import { TotpService } from './totp.service';

const JWT_SECRET = 'test-only-secret-with-at-least-32-chars';

// El JwtService es real: lo importante es qué tokens acepta cada paso
describe('TotpLoginService', () => {
  const jwtService = new JwtService({ secret: JWT_SECRET });
  const totp = { isEnabled: jest.fn(), verify: jest.fn() };
  const usersService = { findById: jest.fn() };
  const loginAttempts = { guard: jest.fn() };
  const user = {
    id: 'user-1',
    email: 'ana@ual.es',
    deactivatedAt: null,
    disabledAt: null,
  };
  const service = new TotpLoginService(
    totp as unknown as TotpService,
    usersService as unknown as UsersService,
    loginAttempts as unknown as LoginAttemptsService,
    jwtService,
    { getOrThrow: () => JWT_SECRET } as unknown as ConfigService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    totp.isEnabled.mockResolvedValue(true);
    usersService.findById.mockResolvedValue(user);
    loginAttempts.guard.mockImplementation(
      (_email: string, attempt: { action: () => Promise<unknown> }) =>
        attempt.action(),
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function createChallenge(): Promise<TotpChallenge> {
    const challenge = await service.createChallenge('user-1');
    if (challenge === null) {
      throw new Error('Expected a challenge');
    }
    return challenge;
  }

  it('does not ask for a code without two-factor authentication', async () => {
    totp.isEnabled.mockResolvedValue(false);

    await expect(service.createChallenge('user-1')).resolves.toBeNull();
  });

  it('gives a challenge that is not valid as an access token', async () => {
    const { challengeToken, expiresInSeconds } = await createChallenge();

    expect(expiresInSeconds).toBe(300);
    // Lo mismo que hace JwtAuthGuard
    await expect(jwtService.verifyAsync(challengeToken)).rejects.toThrow();
  });

  it('returns the user with the challenge and a valid code', async () => {
    const { challengeToken } = await createChallenge();

    await expect(
      service.complete(challengeToken, { code: '123456' }),
    ).resolves.toBe(user);
    expect(totp.verify).toHaveBeenCalledWith('user-1', { code: '123456' });
  });

  it('does not accept an access token as a challenge', async () => {
    const accessToken = await jwtService.signAsync({ sub: 'user-1' });

    await expect(
      service.complete(accessToken, { code: '123456' }),
    ).rejects.toBeInstanceOf(TotpChallengeExpiredError);
    expect(totp.verify).not.toHaveBeenCalled();
  });

  it('expires after 5 minutes', async () => {
    const { challengeToken } = await createChallenge();
    jest.useFakeTimers({ now: Date.now() + 301_000 });

    await expect(
      service.complete(challengeToken, { code: '123456' }),
    ).rejects.toBeInstanceOf(TotpChallengeExpiredError);
  });

  it.each([
    null,
    { ...user, deactivatedAt: new Date() },
    { ...user, disabledAt: new Date() },
  ])('does not let in an account that cannot be used', async (stored) => {
    const { challengeToken } = await createChallenge();
    usersService.findById.mockResolvedValue(stored);

    await expect(
      service.complete(challengeToken, { code: '123456' }),
    ).rejects.toBeInstanceOf(TotpChallengeExpiredError);
  });

  it('starts again if it was disabled between the two steps', async () => {
    const { challengeToken } = await createChallenge();
    totp.verify.mockRejectedValue(new TotpNotEnabledError());

    await expect(
      service.complete(challengeToken, { code: '123456' }),
    ).rejects.toBeInstanceOf(TotpChallengeExpiredError);
  });

  it('counts a wrong code as a failed login', async () => {
    const { challengeToken } = await createChallenge();
    totp.verify.mockRejectedValue(new InvalidTotpCodeError());

    await expect(
      service.complete(challengeToken, { code: '000000' }),
    ).rejects.toBeInstanceOf(InvalidTotpCodeError);
    const [[email, attempt]] = loginAttempts.guard.mock.calls as [
      [string, { isFailure: (error: unknown) => boolean }],
    ];
    expect(email).toBe('ana@ual.es');
    expect(attempt.isFailure(new InvalidTotpCodeError())).toBe(true);
  });

  it('does not hide an unexpected failure', async () => {
    const verify = jest
      .spyOn(jwtService, 'verifyAsync')
      .mockRejectedValueOnce(new Error('boom'));

    await expect(service.complete('token', { code: '123456' })).rejects.toThrow(
      'boom',
    );
    verify.mockRestore();
  });
});
