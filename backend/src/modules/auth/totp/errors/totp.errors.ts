import { BusinessError } from '../../../../shared/errors/business-error';

// Código de la app o de recuperación incorrecto, caducado o ya usado: siempre
// el mismo error (400)
export class InvalidTotpCodeError extends BusinessError {
  constructor() {
    super(
      'INVALID_TOTP_CODE',
      'invalid',
      'The two-factor code is not valid or has already been used',
    );
  }
}

// Han pasado más de 5 minutos desde la contraseña, o el token del primer paso
// no vale: hay que volver a empezar (401)
export class TotpChallengeExpiredError extends BusinessError {
  constructor() {
    super(
      'TOTP_CHALLENGE_EXPIRED',
      'unauthorized',
      'The login has expired: start again with your password',
    );
  }
}

// Hace rato que entró: para activar el doble factor tiene que volver a escribir
// la contraseña (403)
export class PasswordConfirmationRequiredError extends BusinessError {
  constructor() {
    super(
      'PASSWORD_CONFIRMATION_REQUIRED',
      'forbidden',
      'Confirm your password to continue',
    );
  }
}

// Ya está activado: para cambiar de móvil hay que desactivarlo antes (409)
export class TotpAlreadyEnabledError extends BusinessError {
  constructor() {
    super(
      'TOTP_ALREADY_ENABLED',
      'conflict',
      'Two-factor authentication is already enabled',
    );
  }
}

// El principal no restablece el suyo desde el panel: lo quita con un código, o
// se hace en el servidor con npm run reset-totp (409)
export class CannotResetOwnTotpError extends BusinessError {
  constructor() {
    super(
      'CANNOT_RESET_OWN_TOTP',
      'conflict',
      'You cannot reset your own two-factor authentication: disable it with a code',
    );
  }
}

// No hay nada que confirmar o que desactivar (409)
export class TotpNotEnabledError extends BusinessError {
  constructor() {
    super(
      'TOTP_NOT_ENABLED',
      'conflict',
      'Two-factor authentication is not enabled or its setup has not started',
    );
  }
}
