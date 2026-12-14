import { BusinessError } from '../../../shared/errors/business-error';

// Solo el administrador principal gestiona a los demás administradores: dar o
// quitar el perfil, cambiarles los otros e inhabilitar su cuenta. La capa API
// lo traduce a un 403 (PRINCIPAL_ADMIN_REQUIRED)
export class PrincipalAdminRequiredError extends BusinessError {
  constructor() {
    super(
      'PRINCIPAL_ADMIN_REQUIRED',
      'forbidden',
      'Only the principal administrator can manage other administrators',
    );
  }
}
