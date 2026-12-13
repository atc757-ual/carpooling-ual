import { TranslocoService } from '@jsverse/transloco';
import { ApiError } from '../../core/models/api-error.model';
import { formatMinutesSeconds } from './countdown.util';

const ERROR_TRANSLATION_KEYS: Readonly<Record<string, string>> = {
  NETWORK_ERROR: 'auth.errors.network',
  UNKNOWN_ERROR: 'auth.errors.generic',
  VALIDATION_FAILED: 'auth.errors.validation',
  SERVICE_UNAVAILABLE: 'auth.errors.unavailable',
  INVALID_CREDENTIALS: 'auth.errors.invalidCredentials',
  ACCOUNT_DISABLED: 'errors.ACCOUNT_DISABLED',
  INVALID_VERIFICATION_CODE: 'auth.errors.invalidCode',
  PASSWORD_UNCHANGED: 'auth.errors.passwordUnchanged',
  TOO_MANY_ATTEMPTS: 'auth.errors.tooManyAttempts',
  INVALID_TOTP_CODE: 'errors.INVALID_TOTP_CODE',
  TOTP_CHALLENGE_EXPIRED: 'errors.TOTP_CHALLENGE_EXPIRED',
  TOO_MANY_LOGIN_ATTEMPTS: 'auth.errors.tooManyLogins',
  OTP_SEND_RATE_LIMITED: 'errors.OTP_SEND_RATE_LIMITED',
  EMAIL_ALREADY_REGISTERED: 'auth.errors.emailRegistered',
  EMAIL_DOMAIN_NOT_ALLOWED: 'auth.errors.emailDomain',
};

export function getAuthErrorMessage(error: ApiError, transloco: TranslocoService): string {
  if (error.code === 'INTERNAL_ERROR') {
    const reference = error.requestId
      ? transloco.translate('auth.errors.reference', { requestId: error.requestId })
      : '';
    return transloco.translate('auth.errors.internal', { reference });
  }

  const key = ERROR_TRANSLATION_KEYS[error.code] ?? 'auth.errors.generic';
  return error.code === 'OTP_SEND_RATE_LIMITED'
    ? transloco.translate(key, {
        time: formatMinutesSeconds(error.retryAfterSeconds ?? 300),
      })
    : transloco.translate(key);
}
