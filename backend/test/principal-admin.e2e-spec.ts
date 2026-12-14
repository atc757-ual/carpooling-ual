import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EventsService } from '../src/events/events.service';
import { AccountIsPrincipalAdminError } from '../src/modules/users/errors/account-is-principal-admin.error';
import { PrincipalAdminService } from '../src/modules/users/principal-admin.service';
import type { ProfileType } from '../src/modules/users/profile-type';
import { UsersService } from '../src/modules/users/users.service';
import { deleteTestUsers } from './support/cleanup';
import { getPrincipalAdminId } from './support/principal-admin';

// Administrador principal (RF-25) contra la base de datos real. El traspaso se
// prueba en una transacción que se deshace: el principal es uno para todos los
// tests, que van en paralelo
const EMAIL_PREFIX = 'principal-test-';

describe('PrincipalAdminService (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let usersService: UsersService;
  let principalId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);
    usersService = app.get(UsersService);
    principalId = await getPrincipalAdminId(dataSource);
  });

  afterEach(async () => {
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createUser(
    name: string,
    profiles: ProfileType[],
  ): Promise<{ id: string; email: string }> {
    const { id, email } = await usersService.createWithProfiles({
      firstName: name,
      lastName: 'Prueba',
      email: `${EMAIL_PREFIX}${name}@ual.es`,
      passwordHash: 'hash',
      profiles,
    });
    return { id, email };
  }

  async function inRolledBackTransaction(
    work: (manager: EntityManager) => Promise<void>,
  ): Promise<void> {
    const runner = dataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      await work(runner.manager);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  }

  function principalsOf(manager: EntityManager): Promise<{ id: string }[]> {
    return manager.query<{ id: string }[]>(
      'SELECT user_id AS id FROM admin_profiles WHERE is_principal',
    );
  }

  it('transfers it to another administrator: still only one', async () => {
    const eva = await createUser('eva', ['admin']);

    await inRolledBackTransaction(async (manager) => {
      const service = new PrincipalAdminService(
        {
          transaction: (work: (m: EntityManager) => Promise<unknown>) =>
            work(manager),
        } as unknown as DataSource,
        usersService,
        app.get(EventsService),
      );

      await expect(service.transferTo(eva.email.toUpperCase())).resolves.toBe(
        true,
      );
      expect(await principalsOf(manager)).toEqual([{ id: eva.id }]);
      await expect(
        service.assertCanManage(manager, eva.id, principalId),
      ).resolves.toBeUndefined();
    });

    expect(await principalsOf(dataSource.manager)).toEqual([
      { id: principalId },
    ]);
  });

  it('the database admits neither a second one nor an inactive one', async () => {
    const eva = await createUser('eva', ['admin']);

    await expect(
      dataSource.query(
        'UPDATE admin_profiles SET is_principal = true WHERE user_id = $1',
        [eva.id],
      ),
    ).rejects.toThrow('uq_admin_profiles_principal');
    await expect(
      dataSource.query(
        'UPDATE admin_profiles SET is_active = false WHERE is_principal',
      ),
    ).rejects.toThrow('admin_profiles_principal_active_check');
  });

  it('keeps the principal from deleting the account, unlike the others', async () => {
    const eva = await createUser('eva', ['admin']);

    await expect(
      usersService.assertCanDeactivate(principalId),
    ).rejects.toBeInstanceOf(AccountIsPrincipalAdminError);
    await expect(
      usersService.assertCanDeactivate(eva.id),
    ).resolves.toBeUndefined();
  });
});
