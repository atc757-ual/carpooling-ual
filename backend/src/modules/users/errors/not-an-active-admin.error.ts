import { BusinessError } from '../../../shared/errors/business-error';

// npm run set-principal-admin: el principal tiene que ser un administrador que
// pueda entrar (perfil activo y cuenta ni eliminada ni inhabilitada)
export class NotAnActiveAdminError extends BusinessError {
  constructor(email: string) {
    super(
      'NOT_AN_ACTIVE_ADMIN',
      'conflict',
      `${email} is not an active administrator`,
    );
  }
}
