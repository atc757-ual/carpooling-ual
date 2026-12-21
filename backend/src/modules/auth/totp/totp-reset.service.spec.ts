import type { DataSource } from 'typeorm';
import { PrincipalAdminRequiredError } from '../../users/errors/principal-admin-required.error';
import { UserNotFoundError } from '../../users/errors/user-not-found.error';
import type { PrincipalAdminService } from '../../users/principal-admin.service';
import type { UsersService } from '../../users/users.service';
import type { RefreshTokensService } from '../refresh-tokens.service';
import {
  CannotResetOwnTotpError,
  TotpNotEnabledError,
} from './errors/totp.errors';
import { TotpResetService } from './totp-reset.service';
import type { TotpService } from './totp.service';

const CHANGE = { userId: 'admin-2', reason: 'Lost the phone' };

describe('TotpResetService', () => {
  const manager = {};
  const totp = { remove: jest.fn() };
  const usersService = { findById: jest.fn() };
  const principalAdmin = { assertIsPrincipal: jest.fn() };
  const refreshTokens = { revokeAllOfUser: jest.fn() };
  const audit = { record: jest.fn() };
  const mailSender = { send: jest.fn() };
  const service = new TotpResetService(
    {
      transaction: (work: (m: object) => Promise<unknown>) => work(manager),
    } as unknown as DataSource,
    totp as unknown as TotpService,
    usersService as unknown as UsersService,
    principalAdmin as unknown as PrincipalAdminService,
    refreshTokens as unknown as RefreshTokensService,
    audit,
    mailSender,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    usersService.findById.mockResolvedValue({
      id: 'admin-2',
      firstName: 'Luis',
      email: 'luis@ual.es',
      language: 'es',
      deactivatedAt: null,
    });
    totp.remove.mockResolvedValue(true);
  });

  it('removes it, closes the sessions, records why and tells the admin', async () => {
    await service.reset('principal', CHANGE);

    expect(principalAdmin.assertIsPrincipal).toHaveBeenCalledWith(
      manager,
      'principal',
    );
    expect(totp.remove).toHaveBeenCalledWith(manager, 'admin-2');
    expect(refreshTokens.revokeAllOfUser).toHaveBeenCalledWith(
      manager,
      'admin-2',
    );
    expect(audit.record).toHaveBeenCalledWith(manager, {
      adminId: 'principal',
      action: 'totp.reset',
      targetUserId: 'admin-2',
      reason: 'Lost the phone',
    });
    const [[mail]] = mailSender.send.mock.calls as [
      [{ to: string; text: string }],
    ];
    expect(mail.to).toBe('luis@ual.es');
    expect(mail.text).toContain('Hola, Luis:');
    expect(mail.text).not.toContain('Lost the phone');
  });

  it('is only for the principal administrator', async () => {
    principalAdmin.assertIsPrincipal.mockRejectedValue(
      new PrincipalAdminRequiredError(),
    );

    await expect(service.reset('admin-3', CHANGE)).rejects.toBeInstanceOf(
      PrincipalAdminRequiredError,
    );
    expect(totp.remove).not.toHaveBeenCalled();
    expect(mailSender.send).not.toHaveBeenCalled();
  });

  it('does not reset their own', async () => {
    await expect(service.reset('admin-2', CHANGE)).rejects.toBeInstanceOf(
      CannotResetOwnTotpError,
    );
    expect(totp.remove).not.toHaveBeenCalled();
  });

  it('changes nothing when it is not enabled', async () => {
    totp.remove.mockResolvedValue(false);

    await expect(service.reset('principal', CHANGE)).rejects.toBeInstanceOf(
      TotpNotEnabledError,
    );
    expect(refreshTokens.revokeAllOfUser).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(mailSender.send).not.toHaveBeenCalled();
  });

  it('fails for an unknown or deleted account', async () => {
    usersService.findById.mockResolvedValueOnce(null);
    await expect(service.reset('principal', CHANGE)).rejects.toBeInstanceOf(
      UserNotFoundError,
    );

    usersService.findById.mockResolvedValueOnce({ deactivatedAt: new Date() });
    await expect(service.reset('principal', CHANGE)).rejects.toBeInstanceOf(
      UserNotFoundError,
    );
  });

  it('keeps the reset when the email cannot be sent', async () => {
    mailSender.send.mockRejectedValue(new Error('SMTP down'));

    await expect(service.reset('principal', CHANGE)).resolves.toBeUndefined();
  });
});
