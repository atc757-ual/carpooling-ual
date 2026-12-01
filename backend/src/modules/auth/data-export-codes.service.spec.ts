import { Test } from '@nestjs/testing';
import { MailSender } from '../../shared/mail/mail-sender';
import { User } from '../users/entities/user.entity';
import { UserNotFoundError } from '../users/errors/user-not-found.error';
import { UsersService } from '../users/users.service';
import { DataExportCodesService } from './data-export-codes.service';
import { EmailCodesService } from './email-codes.service';
import { OtpSendLimitsService } from './otp-send-limits.service';

describe('DataExportCodesService', () => {
  let service: DataExportCodesService;
  const usersService = { findById: jest.fn() };
  const emailCodes = { issue: jest.fn(), consume: jest.fn() };
  const mailSender = { send: jest.fn() };
  const otpSendLimits = {
    registerSendAttempt: jest.fn(),
    assertNotLocked: jest.fn(),
  };

  function activeUser(overrides: Partial<User> = {}): User {
    return Object.assign(new User(), {
      id: 'user-1',
      firstName: 'Ana',
      email: 'ana@ual.es',
      language: 'es',
      deactivatedAt: null,
      ...overrides,
    });
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        DataExportCodesService,
        { provide: UsersService, useValue: usersService },
        { provide: EmailCodesService, useValue: emailCodes },
        { provide: MailSender, useValue: mailSender },
        { provide: OtpSendLimitsService, useValue: otpSendLimits },
      ],
    }).compile();
    service = moduleRef.get(DataExportCodesService);
  });

  describe('requestCode', () => {
    it('counts the send and mails a data_export code to the user', async () => {
      usersService.findById.mockResolvedValue(activeUser());
      emailCodes.issue.mockResolvedValue('123456');
      mailSender.send.mockResolvedValue(undefined);

      await service.requestCode('user-1');

      expect(otpSendLimits.registerSendAttempt).toHaveBeenCalledWith(
        'ana@ual.es',
      );
      expect(emailCodes.issue).toHaveBeenCalledWith('user-1', 'data_export');
      expect(mailSender.send).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'ana@ual.es' }),
      );
    });

    it('sends nothing when a code was issued less than a minute ago', async () => {
      usersService.findById.mockResolvedValue(activeUser());
      emailCodes.issue.mockResolvedValue(null);

      await service.requestCode('user-1');

      expect(mailSender.send).not.toHaveBeenCalled();
    });

    it('does not fail when the mail cannot be sent', async () => {
      usersService.findById.mockResolvedValue(activeUser());
      emailCodes.issue.mockResolvedValue('123456');
      mailSender.send.mockRejectedValue(new Error('SMTP down'));

      await expect(service.requestCode('user-1')).resolves.toBeUndefined();
    });

    it('throws UserNotFoundError for a missing or deactivated account', async () => {
      usersService.findById.mockResolvedValueOnce(null);
      await expect(service.requestCode('user-1')).rejects.toBeInstanceOf(
        UserNotFoundError,
      );

      usersService.findById.mockResolvedValueOnce(
        activeUser({ deactivatedAt: new Date() }),
      );
      await expect(service.requestCode('user-1')).rejects.toBeInstanceOf(
        UserNotFoundError,
      );
      expect(emailCodes.issue).not.toHaveBeenCalled();
    });
  });

  describe('consumeCode', () => {
    it('checks the lock and spends the data_export code', async () => {
      usersService.findById.mockResolvedValue(activeUser());
      emailCodes.consume.mockResolvedValue(undefined);

      await service.consumeCode('user-1', '123456');

      expect(otpSendLimits.assertNotLocked).toHaveBeenCalledWith('ana@ual.es');
      expect(emailCodes.consume).toHaveBeenCalledWith('user-1', {
        purpose: 'data_export',
        code: '123456',
        onValid: expect.any(Function) as unknown,
      });
    });
  });
});
