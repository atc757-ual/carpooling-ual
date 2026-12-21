import { ProfileRequiredError } from '../../../shared/auth/profile-required.error';
import type { User } from '../../users/entities/user.entity';
import { UserNotFoundError } from '../../users/errors/user-not-found.error';
import type { UsersService } from '../../users/users.service';

// El perfil se mira en la base de datos y no en el token: hasta activar el
// doble factor obligatorio, el token no lleva el de administrador
export async function getTotpAdmin(
  usersService: UsersService,
  userId: string,
): Promise<User> {
  const user = await usersService.findById(userId);
  if (user?.deactivatedAt !== null) {
    throw new UserNotFoundError(userId);
  }
  if (!usersService.getActiveProfiles(user).includes('admin')) {
    throw new ProfileRequiredError(['admin']);
  }
  return user;
}
