import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { EventsService } from '../../../events/events.service';
import { UserProfilesService } from '../../users/user-profiles.service';
import { UsersService } from '../../users/users.service';
import { RefreshTokensService } from '../refresh-tokens.service';
import { TotpRecoveryCode } from './entities/totp-recovery-code.entity';
import { UserTotp } from './entities/user-totp.entity';
import {
  InvalidTotpCodeError,
  TotpAlreadyEnabledError,
  TotpNotEnabledError,
} from './errors/totp.errors';
import { codeOfStep, stepAt } from './totp-code';
import { TotpSecretsService } from './totp-secrets.service';
import { TotpService } from './totp.service';

const NOW = new Date('2026-12-12T10:00:00Z');
const SECRET = Buffer.from('12345678901234567890');
const USER_ID = 'user-1';
const CODE = codeOfStep(SECRET, stepAt(NOW));

// Unitarios con la base de datos simulada; el SQL, las transacciones y los
// bloqueos se prueban en test/totp.e2e-spec.ts
describe('TotpService', () => {
  const manager = {
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    countBy: jest.fn(),
    update: jest.fn(),
    insert: jest.fn(),
    delete: jest.fn(),
    query: jest.fn(),
  };
  const dataSource = { manager, transaction: jest.fn() };
  const refreshTokens = { revokeOtherSessionsOfUser: jest.fn() };
  const events = { record: jest.fn() };
  const userProfiles = { onProfileChanged: jest.fn() };
  const usersService = { onUserDeactivating: jest.fn() };
  const secrets = new TotpSecretsService({
    getOrThrow: () => 'test-only-totp-key-with-at-least-32-chars',
  } as unknown as ConfigService);

  function createService(isRequired = true): TotpService {
    return new TotpService(
      dataSource as unknown as DataSource,
      secrets,
      refreshTokens as unknown as RefreshTokensService,
      events as unknown as EventsService,
      userProfiles as unknown as UserProfilesService,
      usersService as unknown as UsersService,
      { getOrThrow: () => isRequired } as unknown as ConfigService,
    );
  }

  function storedTotp(changes: Partial<UserTotp> = {}): UserTotp {
    return Object.assign(new UserTotp(), {
      userId: USER_ID,
      secretEncrypted: secrets.encrypt(SECRET, USER_ID),
      enabledAt: new Date('2026-12-01T00:00:00Z'),
      lastUsedStep: null,
      ...changes,
    });
  }

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers({ now: NOW });
    dataSource.transaction.mockImplementation(
      (work: (m: typeof manager) => Promise<unknown>) => work(manager),
    );
    manager.update.mockResolvedValue({ affected: 1 });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('isSetupRequired', () => {
    it('is required for an administrator who has not enabled it', async () => {
      manager.findOneBy.mockResolvedValue(null);

      await expect(
        createService().isSetupRequired(USER_ID, ['admin', 'driver']),
      ).resolves.toBe(true);
    });

    it('is still required while the setup is not confirmed', async () => {
      manager.findOneBy.mockResolvedValue(storedTotp({ enabledAt: null }));

      await expect(
        createService().isSetupRequired(USER_ID, ['admin']),
      ).resolves.toBe(true);
    });

    it('is not required once enabled', async () => {
      manager.findOneBy.mockResolvedValue(storedTotp());

      await expect(
        createService().isSetupRequired(USER_ID, ['admin']),
      ).resolves.toBe(false);
    });

    it('does not look it up for other users nor when it is turned off', async () => {
      await expect(
        createService().isSetupRequired(USER_ID, ['driver', 'passenger']),
      ).resolves.toBe(false);
      await expect(
        createService(false).isSetupRequired(USER_ID, ['admin']),
      ).resolves.toBe(false);
      expect(manager.findOneBy).not.toHaveBeenCalled();
    });
  });

  it('describes the status with the recovery codes left', async () => {
    const totp = storedTotp();
    manager.findOneBy.mockResolvedValue(totp);
    manager.countBy.mockResolvedValue(7);

    await expect(createService().getStatus(USER_ID)).resolves.toEqual({
      isEnabled: true,
      isRequired: true,
      enabledAt: totp.enabledAt,
      recoveryCodesLeft: 7,
    });
  });

  describe('start', () => {
    const transaction = manager as unknown as EntityManager;

    it('saves the new secret encrypted', async () => {
      manager.query.mockResolvedValue([{ user_id: USER_ID }]);

      await createService().start(transaction, USER_ID, SECRET);

      const [[, [, stored]]] = manager.query.mock.calls as [
        [string, [string, string]],
      ];
      expect(secrets.decrypt(stored, USER_ID)).toEqual(SECRET);
      expect(Buffer.from(stored, 'base64').includes(SECRET)).toBe(false);
    });

    it('does not replace one that is already enabled', async () => {
      manager.query.mockResolvedValue([]);

      await expect(
        createService().start(transaction, USER_ID, SECRET),
      ).rejects.toBeInstanceOf(TotpAlreadyEnabledError);
    });

    it('says whether it can be started before sending the code', async () => {
      manager.findOneBy.mockResolvedValueOnce(storedTotp({ enabledAt: null }));
      await expect(
        createService().assertNotEnabled(USER_ID),
      ).resolves.toBeUndefined();

      manager.findOneBy.mockResolvedValueOnce(storedTotp());
      await expect(
        createService().assertNotEnabled(USER_ID),
      ).rejects.toBeInstanceOf(TotpAlreadyEnabledError);
    });
  });

  describe('confirm', () => {
    const confirmation = { code: CODE, refreshToken: 'current-session' };

    it('enables it, closes the other sessions and returns the codes once', async () => {
      manager.findOne.mockResolvedValue(storedTotp({ enabledAt: null }));

      const codes = await createService().confirm(USER_ID, confirmation);

      expect(codes).toHaveLength(8);
      expect(manager.update).toHaveBeenCalledWith(
        UserTotp,
        { userId: USER_ID },
        { enabledAt: NOW },
      );
      // En la base de datos, solo su hash
      expect(manager.insert).toHaveBeenCalledWith(
        TotpRecoveryCode,
        codes.map((code) => ({
          userId: USER_ID,
          codeHash: secrets.hashRecoveryCode(code),
        })),
      );
      expect(refreshTokens.revokeOtherSessionsOfUser).toHaveBeenCalledWith(
        manager,
        USER_ID,
        'current-session',
      );
      // El evento no lleva ningún dato del doble factor
      expect(events.record).toHaveBeenCalledWith(manager, {
        type: 'user.totp_enabled',
        sourceEntityId: USER_ID,
        payload: {},
      });
    });

    it('changes nothing with a wrong code', async () => {
      manager.findOne.mockResolvedValue(storedTotp({ enabledAt: null }));

      await expect(
        createService().confirm(USER_ID, { ...confirmation, code: '000000' }),
      ).rejects.toBeInstanceOf(InvalidTotpCodeError);
      expect(manager.update).not.toHaveBeenCalled();
      expect(refreshTokens.revokeOtherSessionsOfUser).not.toHaveBeenCalled();
    });

    it.each([
      ['has not started', null, TotpNotEnabledError],
      ['is already enabled', storedTotp(), TotpAlreadyEnabledError],
    ])('fails when the setup %s', async (_case, totp, expectedError) => {
      manager.findOne.mockResolvedValue(totp);

      await expect(
        createService().confirm(USER_ID, confirmation),
      ).rejects.toBeInstanceOf(expectedError);
    });
  });

  describe('verify', () => {
    it('accepts the code of the app and remembers its step', async () => {
      manager.findOne.mockResolvedValue(storedTotp());

      await createService().verify(USER_ID, { code: CODE });

      expect(manager.update).toHaveBeenCalledWith(
        UserTotp,
        { userId: USER_ID },
        { lastUsedStep: stepAt(NOW) },
      );
    });

    it('does not accept the same code twice', async () => {
      manager.findOne.mockResolvedValue(
        storedTotp({ lastUsedStep: stepAt(NOW) }),
      );

      await expect(
        createService().verify(USER_ID, { code: CODE }),
      ).rejects.toBeInstanceOf(InvalidTotpCodeError);
    });

    it('accepts a recovery code that has not been used', async () => {
      manager.findOne.mockResolvedValue(storedTotp());

      await createService().verify(USER_ID, { recoveryCode: 'abcde-fghij' });

      expect(manager.update).toHaveBeenCalledWith(
        TotpRecoveryCode,
        expect.objectContaining({
          userId: USER_ID,
          codeHash: secrets.hashRecoveryCode('ABCDE-FGHIJ'),
        }),
        { usedAt: NOW },
      );
    });

    it('rejects an unknown or used recovery code', async () => {
      manager.findOne.mockResolvedValue(storedTotp());
      manager.update.mockResolvedValue({ affected: 0 });

      await expect(
        createService().verify(USER_ID, { recoveryCode: 'ABCDE-FGHIJ' }),
      ).rejects.toBeInstanceOf(InvalidTotpCodeError);
    });

    it('rejects a request without any code', async () => {
      manager.findOne.mockResolvedValue(storedTotp());

      await expect(createService().verify(USER_ID, {})).rejects.toBeInstanceOf(
        InvalidTotpCodeError,
      );
    });

    it.each([null, storedTotp({ enabledAt: null })])(
      'fails when it is not enabled',
      async (totp) => {
        manager.findOne.mockResolvedValue(totp);

        await expect(
          createService().verify(USER_ID, { code: CODE }),
        ).rejects.toBeInstanceOf(TotpNotEnabledError);
      },
    );
  });

  describe('disable and reset', () => {
    it('disables it with a valid code', async () => {
      manager.findOne.mockResolvedValue(storedTotp());

      await createService().disable(USER_ID, { code: CODE });

      expect(manager.delete).toHaveBeenCalledWith(UserTotp, {
        userId: USER_ID,
      });
      expect(events.record).toHaveBeenCalledWith(manager, {
        type: 'user.totp_disabled',
        sourceEntityId: USER_ID,
        payload: {},
      });
    });

    it('keeps it with a wrong code', async () => {
      manager.findOne.mockResolvedValue(storedTotp());

      await expect(
        createService().disable(USER_ID, { code: '000000' }),
      ).rejects.toBeInstanceOf(InvalidTotpCodeError);
      expect(manager.delete).not.toHaveBeenCalled();
    });

    it('resets it without a code and says whether it was enabled', async () => {
      manager.findOne.mockResolvedValueOnce(storedTotp());
      await expect(createService().reset(USER_ID)).resolves.toBe(true);

      manager.findOne.mockResolvedValueOnce(null);
      await expect(createService().reset(USER_ID)).resolves.toBe(false);
      expect(manager.delete).toHaveBeenCalledTimes(1);
    });

    it('removes an unconfirmed setup without recording an event', async () => {
      manager.findOne.mockResolvedValue(storedTotp({ enabledAt: null }));

      await expect(createService().reset(USER_ID)).resolves.toBe(false);
      expect(manager.delete).toHaveBeenCalled();
      expect(events.record).not.toHaveBeenCalled();
    });
  });

  describe('when the account stops being an administrator', () => {
    type ProfileListener = (
      m: typeof manager,
      change: { userId: string; profile: string; isActive: boolean },
    ) => Promise<void>;

    function profileListener(): ProfileListener {
      createService().onModuleInit();
      const [[listener]] = userProfiles.onProfileChanged.mock.calls as [
        [ProfileListener],
      ];
      return listener;
    }

    it('removes it when the admin profile is deactivated', async () => {
      manager.findOne.mockResolvedValue(storedTotp());

      await profileListener()(manager, {
        userId: USER_ID,
        profile: 'admin',
        isActive: false,
      });

      expect(manager.delete).toHaveBeenCalled();
    });

    it.each([
      { profile: 'admin', isActive: true },
      { profile: 'driver', isActive: false },
    ])('keeps it after another change (%o)', async (change) => {
      await profileListener()(manager, { userId: USER_ID, ...change });

      expect(manager.delete).not.toHaveBeenCalled();
    });

    it('removes it when the account is deactivated', async () => {
      manager.findOne.mockResolvedValue(storedTotp());
      createService().onModuleInit();
      const [[listener]] = usersService.onUserDeactivating.mock.calls as [
        [(m: typeof manager, userId: string) => Promise<void>],
      ];

      await listener(manager, USER_ID);

      expect(manager.delete).toHaveBeenCalled();
    });
  });
});
