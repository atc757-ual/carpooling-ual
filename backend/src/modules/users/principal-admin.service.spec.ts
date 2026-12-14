import { DataSource, EntityManager } from 'typeorm';
import { EventsService } from '../../events/events.service';
import { AdminProfile } from './entities/admin-profile.entity';
import { User } from './entities/user.entity';
import { AccountIsPrincipalAdminError } from './errors/account-is-principal-admin.error';
import { NotAnActiveAdminError } from './errors/not-an-active-admin.error';
import { PrincipalAdminRequiredError } from './errors/principal-admin-required.error';
import { PrincipalAdminService } from './principal-admin.service';
import { UsersService } from './users.service';

// Administrador principal (RF-25), con la base de datos simulada. El índice
// que impide que haya dos, en test/principal-admin.e2e-spec.ts
describe('PrincipalAdminService', () => {
  const findUser = jest.fn();
  const findProfile = jest.fn();
  const existsBy = jest.fn();
  const update = jest.fn();
  const manager = {
    findOne: (entity: unknown): unknown =>
      entity === User ? findUser() : findProfile(),
    existsBy,
    update,
  } as unknown as EntityManager;
  const dataSource = {
    transaction: (work: (m: EntityManager) => Promise<unknown>) =>
      work(manager),
  } as unknown as DataSource;
  const onDeactivationCheck = jest.fn();
  const onUserDeactivating = jest.fn();
  const usersService = {
    onDeactivationCheck,
    onUserDeactivating,
  } as unknown as UsersService;
  const record = jest.fn();
  const service = new PrincipalAdminService(dataSource, usersService, {
    record,
  } as unknown as EventsService);

  function user(values: Partial<User> = {}): User {
    return Object.assign(new User(), {
      id: 'ana',
      deactivatedAt: null,
      disabledAt: null,
      ...values,
    });
  }

  function principal(userId: string): AdminProfile {
    return Object.assign(new AdminProfile(), { userId, isPrincipal: true });
  }

  beforeEach(() => {
    jest.resetAllMocks();
    findUser.mockResolvedValue(user());
    findProfile.mockResolvedValue(principal('old'));
    existsBy.mockResolvedValue(true);
  });

  describe('assertCanManage', () => {
    it('lets any administrator manage a user and themselves', async () => {
      existsBy.mockResolvedValue(false);
      findProfile.mockResolvedValue(null);
      await service.assertCanManage(manager, 'admin-1', 'user-1');

      existsBy.mockResolvedValue(true);
      await service.assertCanManage(manager, 'admin-1', 'admin-1');

      expect(findProfile).not.toHaveBeenCalled();
    });

    it('lets only the principal manage another administrator', async () => {
      await service.assertCanManage(manager, 'old', 'admin-1');

      findProfile.mockResolvedValue(null);
      await expect(
        service.assertCanManage(manager, 'admin-2', 'admin-1'),
      ).rejects.toBeInstanceOf(PrincipalAdminRequiredError);
    });
  });

  it('keeps the account of the principal from being deleted', async () => {
    service.onModuleInit();
    const [check] = onDeactivationCheck.mock.calls[0] as [
      (m: EntityManager, userId: string) => Promise<void>,
    ];
    expect(onUserDeactivating).toHaveBeenCalledWith(check);

    await expect(check(manager, 'old')).rejects.toBeInstanceOf(
      AccountIsPrincipalAdminError,
    );
    existsBy.mockResolvedValue(false);
    await expect(check(manager, 'user-1')).resolves.toBeUndefined();
  });

  describe('transferTo', () => {
    it('takes it from the previous one before giving it, and records it', async () => {
      await expect(service.transferTo('ana@ual.es')).resolves.toBe(true);

      expect(update.mock.calls).toEqual([
        [AdminProfile, { userId: 'old' }, { isPrincipal: false }],
        [AdminProfile, { userId: 'ana' }, { isPrincipal: true }],
      ]);
      expect(record).toHaveBeenCalledWith(manager, {
        type: 'user.principal_admin_assigned',
        sourceEntityId: 'ana',
        payload: { previousAdminId: 'old' },
      });
    });

    it('assigns it when there was none', async () => {
      findProfile.mockResolvedValue(null);

      await expect(service.transferTo('ana@ual.es')).resolves.toBe(true);

      expect(update).toHaveBeenCalledTimes(1);
      expect(record).toHaveBeenCalledWith(
        manager,
        expect.objectContaining({ payload: { previousAdminId: null } }),
      );
    });

    it('changes nothing when they already are', async () => {
      findProfile.mockResolvedValue(principal('ana'));

      await expect(service.transferTo('ana@ual.es')).resolves.toBe(false);

      expect(update).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
    });

    it.each([
      ['an unknown email', null],
      ['a deleted account', user({ deactivatedAt: new Date() })],
      ['a disabled account', user({ disabledAt: new Date() })],
    ])('rejects %s', async (_case, found) => {
      findUser.mockResolvedValue(found);

      await expect(service.transferTo('ana@ual.es')).rejects.toBeInstanceOf(
        NotAnActiveAdminError,
      );
      expect(update).not.toHaveBeenCalled();
    });

    it('rejects a user who is not an active administrator', async () => {
      existsBy.mockResolvedValue(false);

      await expect(service.transferTo('ana@ual.es')).rejects.toBeInstanceOf(
        NotAnActiveAdminError,
      );
      expect(update).not.toHaveBeenCalled();
    });
  });
});
