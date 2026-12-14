import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { EventsService } from '../../events/events.service';
import { AdminProfile } from './entities/admin-profile.entity';
import { User } from './entities/user.entity';
import { AccountIsPrincipalAdminError } from './errors/account-is-principal-admin.error';
import { NotAnActiveAdminError } from './errors/not-an-active-admin.error';
import { PrincipalAdminRequiredError } from './errors/principal-admin-required.error';
import { UsersService } from './users.service';

// Administrador principal (RF-25): hay uno como mucho (índice único) y es el
// único que gestiona a los demás administradores. Se comprueba en la base de
// datos y no en el token: tras un traspaso vale al momento
@Injectable()
export class PrincipalAdminService implements OnModuleInit {
  constructor(
    private readonly dataSource: DataSource,
    private readonly usersService: UsersService,
    private readonly eventsService: EventsService,
  ) {}

  // Su cuenta no se elimina sin traspasarlo: se avisa antes de enviar el
  // código de la baja y se vuelve a comprobar al confirmarla
  onModuleInit(): void {
    const assertCanLeave = (
      manager: EntityManager,
      userId: string,
    ): Promise<void> => this.assertIsNotPrincipal(manager, userId);
    this.usersService.onDeactivationCheck(assertCanLeave);
    this.usersService.onUserDeactivating(assertCanLeave);
  }

  // La fila queda compartida (FOR SHARE) hasta el final de la transacción: un
  // traspaso a la vez espera a que termine el cambio
  async assertIsPrincipal(
    manager: EntityManager,
    adminId: string,
  ): Promise<void> {
    const principal = await manager.findOne(AdminProfile, {
      where: { userId: adminId, isPrincipal: true },
      lock: { mode: 'pessimistic_read' },
    });
    if (principal === null) {
      throw new PrincipalAdminRequiredError();
    }
  }

  // Cambiar algo de otra persona: si es administradora, solo el principal. Con
  // la fila del usuario ya bloqueada, no puede pasar a serlo entretanto
  async assertCanManage(
    manager: EntityManager,
    adminId: string,
    userId: string,
  ): Promise<void> {
    const isOtherAdmin =
      userId !== adminId &&
      (await manager.existsBy(AdminProfile, { userId, isActive: true }));
    if (isOtherAdmin) {
      await this.assertIsPrincipal(manager, adminId);
    }
  }

  // npm run set-principal-admin: lo pasa a otro administrador activo. El
  // anterior sigue siendo administrador. Devuelve false si ya lo era
  async transferTo(email: string): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      // Mismo orden que los demás cambios: el usuario y después los perfiles
      const user = await manager.findOne(User, {
        where: { email },
        lock: { mode: 'pessimistic_write' },
      });
      if (user === null || user.deactivatedAt || user.disabledAt) {
        throw new NotAnActiveAdminError(email);
      }
      const previous = await manager.findOne(AdminProfile, {
        where: { isPrincipal: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (previous?.userId === user.id) {
        return false;
      }
      if (
        !(await manager.existsBy(AdminProfile, {
          userId: user.id,
          isActive: true,
        }))
      ) {
        throw new NotAnActiveAdminError(email);
      }
      // Primero se le quita al anterior: el índice no admite dos
      if (previous !== null) {
        await this.setPrincipal(manager, previous.userId, false);
      }
      await this.setPrincipal(manager, user.id, true);
      await this.eventsService.record(manager, {
        type: 'user.principal_admin_assigned',
        sourceEntityId: user.id,
        payload: { previousAdminId: previous?.userId ?? null },
      });
      return true;
    });
  }

  private async assertIsNotPrincipal(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    if (await manager.existsBy(AdminProfile, { userId, isPrincipal: true })) {
      throw new AccountIsPrincipalAdminError();
    }
  }

  private async setPrincipal(
    manager: EntityManager,
    userId: string,
    isPrincipal: boolean,
  ): Promise<void> {
    await manager.update(AdminProfile, { userId }, { isPrincipal });
  }
}
