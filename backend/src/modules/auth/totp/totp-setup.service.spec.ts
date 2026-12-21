import { hash } from 'bcryptjs';
import type { EntityManager } from 'typeorm';
import { ProfileRequiredError } from '../../../shared/auth/profile-required.error';
import type { UsersService } from '../../users/users.service';
import type { EmailCodesService } from '../email-codes.service';
import { InvalidCredentialsError } from '../errors/invalid-credentials.error';
import { InvalidVerificationCodeError } from '../errors/invalid-verification-code.error';
import type { LoginAttemptsService } from '../login-attempts.service';
import type { OtpSendLimitsService } from '../otp-send-limits.service';
import {
  PasswordConfirmationRequiredError,
  TotpAlreadyEnabledError,
} from './errors/totp.errors';
import { TotpSetupService } from './totp-setup.service';
import type { TotpService } from './totp.service';

const USER_ID = 'user-1';
const EMAIL = 'ana@ual.es';
const RECENT = { isPasswordRecent: true };

interface Consumption {
  purpose: string;
  code: string;
  onValid: (manager: EntityManager) => Promise<void>;
}

describe('TotpSetupService', () => {
  const totp = { assertNotEnabled: jest.fn(), start: jest.fn() };
  const usersService = {
    findById: jest.fn(),
    findByEmailWithPassword: jest.fn(),
    getActiveProfiles: jest.fn(),
  };
  const loginAttempts = {
    assertNotLocked: jest.fn(),
    recordFailure: jest.fn(),
  };
  const emailCodes = { issue: jest.fn(), consume: jest.fn() };
  const otpSendLimits = {
    registerSendAttempt: jest.fn(),
    assertNotLocked: jest.fn(),
  };
  const mailSender = { send: jest.fn() };
  const service = new TotpSetupService(
    totp as unknown as TotpService,
    usersService as unknown as UsersService,
    loginAttempts as unknown as LoginAttemptsService,
    emailCodes as unknown as EmailCodesService,
    otpSendLimits as unknown as OtpSendLimitsService,
    mailSender,
  );

  beforeEach(async () => {
    jest.resetAllMocks();
    usersService.findById.mockResolvedValue({
      id: USER_ID,
      firstName: 'Ana',
      email: EMAIL,
      language: 'es',
      deactivatedAt: null,
    });
    usersService.getActiveProfiles.mockReturnValue(['admin']);
    usersService.findByEmailWithPassword.mockResolvedValue({
      passwordHash: await hash('secret-password', 4),
    });
    emailCodes.issue.mockResolvedValue('042137');
  });

  describe('requestCode', () => {
    it('emails the code without the password right after the login', async () => {
      await service.requestCode(USER_ID, RECENT);

      expect(usersService.findByEmailWithPassword).not.toHaveBeenCalled();
      expect(otpSendLimits.registerSendAttempt).toHaveBeenCalledWith(EMAIL);
      expect(emailCodes.issue).toHaveBeenCalledWith(USER_ID, 'totp_setup');
      expect(mailSender.send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: EMAIL,
          text: expect.stringContaining('042137') as string,
        }),
      );
    });

    it('asks for the password in an older session', async () => {
      await expect(
        service.requestCode(USER_ID, { isPasswordRecent: false }),
      ).rejects.toBeInstanceOf(PasswordConfirmationRequiredError);
      expect(emailCodes.issue).not.toHaveBeenCalled();
    });

    it('emails the code with the right password', async () => {
      await service.requestCode(USER_ID, {
        password: 'secret-password',
        isPasswordRecent: false,
      });

      expect(mailSender.send).toHaveBeenCalledTimes(1);
    });

    it('counts a wrong password as a failed login', async () => {
      await expect(
        service.requestCode(USER_ID, {
          password: 'wrong-password',
          isPasswordRecent: false,
        }),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
      expect(loginAttempts.recordFailure).toHaveBeenCalledWith(EMAIL);
      expect(emailCodes.issue).not.toHaveBeenCalled();
    });

    it('sends nothing when it is already enabled', async () => {
      totp.assertNotEnabled.mockRejectedValue(new TotpAlreadyEnabledError());

      await expect(service.requestCode(USER_ID, RECENT)).rejects.toBeInstanceOf(
        TotpAlreadyEnabledError,
      );
      expect(emailCodes.issue).not.toHaveBeenCalled();
    });

    it('sends nothing less than a minute after the previous code', async () => {
      emailCodes.issue.mockResolvedValue(null);

      await service.requestCode(USER_ID, RECENT);

      expect(mailSender.send).not.toHaveBeenCalled();
    });

    it('does not fail when the email cannot be sent', async () => {
      mailSender.send.mockRejectedValue(new Error('SMTP down'));

      await expect(
        service.requestCode(USER_ID, RECENT),
      ).resolves.toBeUndefined();
    });

    it('is only for administrators', async () => {
      usersService.getActiveProfiles.mockReturnValue(['driver']);

      await expect(service.requestCode(USER_ID, RECENT)).rejects.toBeInstanceOf(
        ProfileRequiredError,
      );
    });
  });

  describe('start', () => {
    it('spends the code and saves the key in the same transaction', async () => {
      const manager = {} as EntityManager;
      emailCodes.consume.mockImplementation(
        (_userId: string, { onValid }: Consumption) => onValid(manager),
      );

      const enrollment = await service.start(USER_ID, '042137');

      expect(otpSendLimits.assertNotLocked).toHaveBeenCalledWith(EMAIL);
      expect(emailCodes.consume).toHaveBeenCalledWith(
        USER_ID,
        expect.objectContaining({ purpose: 'totp_setup', code: '042137' }),
      );
      expect(totp.start).toHaveBeenCalledWith(
        manager,
        USER_ID,
        expect.any(Buffer),
      );
      expect(enrollment.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(enrollment.otpauthUri).toContain(enrollment.secret);
    });

    it('shows no key with a wrong code', async () => {
      emailCodes.consume.mockRejectedValue(new InvalidVerificationCodeError());

      await expect(service.start(USER_ID, '000000')).rejects.toBeInstanceOf(
        InvalidVerificationCodeError,
      );
      expect(totp.start).not.toHaveBeenCalled();
    });
  });
});
