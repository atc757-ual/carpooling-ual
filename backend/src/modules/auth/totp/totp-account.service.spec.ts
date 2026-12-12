import { hash } from 'bcryptjs';
import { ProfileRequiredError } from '../../../shared/auth/profile-required.error';
import { UserNotFoundError } from '../../users/errors/user-not-found.error';
import { UsersService } from '../../users/users.service';
import { InvalidCredentialsError } from '../errors/invalid-credentials.error';
import { LoginAttemptsService } from '../login-attempts.service';
import {
  InvalidTotpCodeError,
  PasswordConfirmationRequiredError,
  TotpNotEnabledError,
} from './errors/totp.errors';
import { TotpAccountService } from './totp-account.service';
import { TotpService } from './totp.service';

const EMAIL = 'ana@ual.es';
const ENROLLMENT = { secret: 'ABC', otpauthUri: 'otpauth://totp/x' };

describe('TotpAccountService', () => {
  const totp = {
    getStatus: jest.fn(),
    start: jest.fn(),
    confirm: jest.fn(),
    disable: jest.fn(),
    reset: jest.fn(),
  };
  const usersService = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    findByEmailWithPassword: jest.fn(),
    getActiveProfiles: jest.fn(),
  };
  const loginAttempts = {
    assertNotLocked: jest.fn(),
    recordFailure: jest.fn(),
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
    totp.start.mockResolvedValue(ENROLLMENT);
    loginAttempts.guard.mockImplementation(
      (_email: string, attempt: { action: () => Promise<unknown> }) =>
        attempt.action(),
    );
  });

  describe('start', () => {
    beforeEach(async () => {
      usersService.findByEmailWithPassword.mockResolvedValue({
        passwordHash: await hash('secret-password', 4),
      });
    });

    it('does not ask for the password right after the login', async () => {
      await expect(
        service.start('user-1', { isPasswordRecent: true }),
      ).resolves.toBe(ENROLLMENT);
      expect(usersService.findByEmailWithPassword).not.toHaveBeenCalled();
    });

    it('asks for the password in an older session', async () => {
      await expect(
        service.start('user-1', { isPasswordRecent: false }),
      ).rejects.toBeInstanceOf(PasswordConfirmationRequiredError);
      expect(totp.start).not.toHaveBeenCalled();
    });

    it('starts with the right password', async () => {
      await expect(
        service.start('user-1', {
          password: 'secret-password',
          isPasswordRecent: false,
        }),
      ).resolves.toBe(ENROLLMENT);
    });

    it('counts a wrong password as a failed login', async () => {
      await expect(
        service.start('user-1', {
          password: 'wrong-password',
          isPasswordRecent: false,
        }),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
      expect(loginAttempts.recordFailure).toHaveBeenCalledWith(EMAIL);
      expect(totp.start).not.toHaveBeenCalled();
    });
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
