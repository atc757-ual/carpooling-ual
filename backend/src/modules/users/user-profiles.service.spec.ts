import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../../audit/audit.service';
import { EventsService } from '../../events/events.service';
import { AdminProfile } from './entities/admin-profile.entity';
import { DriverProfile } from './entities/driver-profile.entity';
import { User } from './entities/user.entity';
import { UserNotFoundError } from './errors/user-not-found.error';
import { CannotChangeOwnAdminError } from './errors/cannot-change-own-admin.error';
import { PrincipalAdminRequiredError } from './errors/principal-admin-required.error';
import { PrincipalAdminService } from './principal-admin.service';
import { UserProfilesService } from './user-profiles.service';

// Tests unitarios de quién puede cambiar cada perfil. Contra la base de datos,
// en test/user-profiles-service.e2e-spec.ts
describe('UserProfilesService', () => {
  const manager = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const dataSource = {
    transaction: (work: (m: EntityManager) => Promise<void>) =>
      work(manager as unknown as EntityManager),
  } as unknown as DataSource;
  const eventsService = { record: jest.fn() } as unknown as EventsService;
  const auditRecord = jest.fn();
  const audit = { record: auditRecord } as unknown as AuditService;
  const principalAdmin = {
    assertCanManage: jest.fn(),
    assertIsPrincipal: jest.fn(),
  };
  const service = new UserProfilesService(
    dataSource,
    eventsService,
    audit,
    principalAdmin as unknown as PrincipalAdminService,
  );

  function admin(userId: string): AdminProfile {
    return Object.assign(new AdminProfile(), { userId, isActive: true });
  }

  function user(deactivatedAt: Date | null = null): User {
    return Object.assign(new User(), { id: 'target', deactivatedAt });
  }

  beforeEach(() => {
    jest.resetAllMocks();
    manager.findOne.mockResolvedValue(user());
  });

  it.each([true, false])(
    'only the principal grants or removes the admin profile (granting: %s)',
    async (isActive) => {
      principalAdmin.assertIsPrincipal.mockRejectedValue(
        new PrincipalAdminRequiredError(),
      );

      await expect(
        service.setProfileActive('other-admin', {
          userId: 'target',
          profile: 'admin',
          isActive,
          reason: 'Reason given by the admin',
        }),
      ).rejects.toBeInstanceOf(PrincipalAdminRequiredError);
      expect(manager.save).not.toHaveBeenCalled();
      expect(manager.update).not.toHaveBeenCalled();
    },
  );

  it('asks who can manage the user to change the other profiles', async () => {
    principalAdmin.assertCanManage.mockRejectedValue(
      new PrincipalAdminRequiredError(),
    );

    await expect(
      service.setProfileActive('other-admin', {
        userId: 'target',
        profile: 'driver',
        isActive: true,
        reason: 'Reason given by the admin',
      }),
    ).rejects.toBeInstanceOf(PrincipalAdminRequiredError);
    expect(principalAdmin.assertCanManage).toHaveBeenCalledWith(
      manager,
      'other-admin',
      'target',
    );
  });

  it('nobody removes their own admin profile, not even the principal', async () => {
    await expect(
      service.setProfileActive('target', {
        userId: 'target',
        profile: 'admin',
        isActive: false,
        reason: 'Reason given by the admin',
      }),
    ).rejects.toBeInstanceOf(CannotChangeOwnAdminError);
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('lets the principal remove another administrator', async () => {
    manager.findOne
      .mockResolvedValueOnce(user())
      .mockResolvedValueOnce(admin('target'));

    await service.setProfileActive('principal', {
      userId: 'target',
      profile: 'admin',
      isActive: false,
      reason: 'Reason given by the admin',
    });

    expect(manager.update).toHaveBeenCalledWith(
      AdminProfile,
      { userId: 'target' },
      { isActive: false },
    );
  });

  it('grants a driver profile the user did not have', async () => {
    manager.findOne.mockResolvedValueOnce(user()).mockResolvedValueOnce(null);
    manager.create.mockImplementation(
      (_entity: unknown, values: object) => values,
    );

    await service.setProfileActive('admin-1', {
      userId: 'target',
      profile: 'driver',
      isActive: true,
      reason: 'Asked by the user at the desk',
    });

    expect(manager.create).toHaveBeenCalledWith(DriverProfile, {
      userId: 'target',
    });
    expect(manager.save).toHaveBeenCalledWith({ userId: 'target' });
    expect(auditRecord).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({ action: 'profile.activated' }),
    );
  });

  it('does nothing when deactivating a profile the user does not have', async () => {
    manager.findOne.mockResolvedValueOnce(user()).mockResolvedValueOnce(null);

    await service.setProfileActive('admin-1', {
      userId: 'target',
      profile: 'passenger',
      isActive: false,
      reason: 'Reason given by the admin',
    });

    expect(manager.save).not.toHaveBeenCalled();
    expect(auditRecord).not.toHaveBeenCalled();
  });

  it('does not manage a deleted account', async () => {
    manager.findOne.mockResolvedValueOnce(user(new Date()));

    await expect(
      service.setProfileActive('admin-1', {
        userId: 'target',
        profile: 'driver',
        isActive: true,
        reason: 'Reason given by the admin',
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
