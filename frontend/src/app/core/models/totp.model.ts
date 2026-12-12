// Doble factor de los administradores (/api/users/me/totp y el segundo paso
// del login)

export interface TotpStatus {
  '@type': 'TotpStatus';
  isEnabled: boolean;
  // Sin él no se entra en el panel: no se puede quitar, solo cambiar de móvil
  isRequired: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
}

// El secreto que se guarda en la app autenticadora: en el QR (la URI) o escrito
// a mano. Solo se ve al activarlo
export interface TotpEnrollment {
  '@type': 'TotpEnrollment';
  secret: string;
  otpauthUri: string;
}

export interface TotpRecoveryCodes {
  '@type': 'TotpRecoveryCodes';
  recoveryCodes: string[];
}

// Lo que responde el login en vez de la sesión si la cuenta tiene doble factor
export interface TotpChallenge {
  '@type': 'TotpChallenge';
  challengeToken: string;
  expiresIn: number;
}

// Para entrar o para quitarlo: con el código de la app o con uno de recuperación
export type TotpLoginCode = { code: string } | { recoveryCode: string };

// «ABCDE-FGHIJ»: en minúsculas o sin guion también vale, lo arregla la API
export const RECOVERY_CODE_PATTERN = /^\s*[a-z2-7]{5}[\s-]?[a-z2-7]{5}\s*$/i;
