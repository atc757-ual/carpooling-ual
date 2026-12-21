import { BusinessError } from '../../../shared/errors/business-error';

// El administrador principal no puede eliminar su cuenta: nadie podría
// gestionar a los demás. Antes se traspasa en el servidor
// (npm run set-principal-admin). La capa API lo traduce a un 409
// (ACCOUNT_IS_PRINCIPAL_ADMIN)
export class AccountIsPrincipalAdminError extends BusinessError {
  constructor() {
    super(
      'ACCOUNT_IS_PRINCIPAL_ADMIN',
      'conflict',
      'The principal administrator must be transferred before deleting this account',
    );
  }
}
