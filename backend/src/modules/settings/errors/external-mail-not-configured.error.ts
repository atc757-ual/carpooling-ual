import { BusinessError } from '../../../shared/errors/business-error';

// Encender los correos reales sin el servidor SMTP real en el .env
// (EXTERNAL_SMTP_*): no habría por dónde enviarlos. La capa API lo traduce a
// un 409 (EXTERNAL_MAIL_NOT_CONFIGURED)
export class ExternalMailNotConfiguredError extends BusinessError {
  constructor() {
    super(
      'EXTERNAL_MAIL_NOT_CONFIGURED',
      'conflict',
      'There is no external SMTP server in the environment',
    );
  }
}
