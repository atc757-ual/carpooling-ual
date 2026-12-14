import { ProfileRequiredError } from '../../../shared/auth/profile-required.error';
import { UserNotFoundError } from '../../users/errors/user-not-found.error';
import { UsersService } from '../../users/users.service';
import { LoginAttemptsService } from '../login-attempts.service';
import {
  InvalidTotpCodeError,
  TotpNotEnabledError,
} from './errors/totp.errors';
import { TotpAccountService } from './totp-account.service';
import { TotpService } from './totp.service';

const EMAIL = 'ana@ual.es';

describe('TotpAccountService', () => {
  const totp = {
    getStatus: jest.fn(),
    confirm: jest.fn(),
    disable: jest.fn(),
    reset: jest.fn(),
  };
  const usersService = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    getActiveProfiles: jest.fn(),
  };
  const loginAttempts = {
    guard: jest.fn(),
  };
  const service = new TotpAccountService(
    totp as unknown as TotpService,
    usersService as unknown as UsersService,
    loginAttempts as unknown as LoginAttemptsService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    usersService.findById.mockResolvedValue({
      id: 'user-1',
      email: EMAIL,
      deactivatedAt: null,
    });
    usersService.getActiveProfiles.mockReturnValue(['admin']);
    loginAttempts.guard.mockImplementation(
      (_email: string, attempt: { action: () => Promise<unknown> }) =>
        attempt.action(),
    );
  });

  it('is only for administrators, whatever their token says', async () => {
    usersService.getActiveProfiles.mockReturnValue(['driver']);

    await expect(service.getStatus('user-1')).rejects.toBeInstanceOf(
      ProfileRequiredError,
    );
  });

  it('fails for a deactivated account', async () => {
    usersService.findById.mockResolvedValue({ deactivatedAt: new Date() });

    await expect(service.getStatus('user-1')).rejects.toBeInstanceOf(
      UserNotFoundError,
    );
  });

  it('confirms and disables within the limit of failed logins', async () => {
    const confirmation = { code: '123456', refreshToken: 'session' };
    totp.confirm.mockResolvedValue(['ABCDE-FGHIJ']);

    await expect(service.confirm('user-1', confirmation)).resolves.toEqual([
      'ABCDE-FGHIJ',
    ]);
    await service.disable('user-1', { code: '123456' });

    expect(totp.disable).toHaveBeenCalledWith('user-1', { code: '123456' });
    const [[email, attempt]] = loginAttempts.guard.mock.calls as [
      [string, { isFailure: (error: unknown) => boolean }],
    ];
    expect(email).toBe(EMAIL);
    // Solo cuenta el código incorrecto
    expect(attempt.isFailure(new InvalidTotpCodeError())).toBe(true);
    expect(attempt.isFailure(new TotpNotEnabledError())).toBe(false);
  });

  it('resets it by email, if the account exists', async () => {
    usersService.findByEmail.mockResolvedValueOnce({ id: 'user-1' });
    totp.reset.mockResolvedValue(true);
    await expect(service.resetByEmail(EMAIL)).resolves.toBe(true);

    usersService.findByEmail.mockResolvedValueOnce(null);
    await expect(service.resetByEmail('nadie@ual.es')).resolves.toBe(false);
  });
});
