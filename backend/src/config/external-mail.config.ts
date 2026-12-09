import { parseSmtpSettings, type SmtpSettings } from './smtp.config';

// El servidor SMTP real para probar los correos (p. ej. Gmail con una
// contraseña de aplicación). Es opcional: sin EXTERNAL_SMTP_HOST, todos los
// correos van siempre al servidor de siempre (Mailpit en desarrollo). Con él,
// el administrador decide en el panel si se usa y a qué direcciones (Ajustes →
// «Correos»); aquí solo el servidor y sus credenciales, que son secretos
export interface ExternalMailConfig {
  smtp: SmtpSettings;
  // Remitente: los servidores reales exigen uno de su dominio (en Gmail, la
  // propia cuenta)
  from: string;
}

export interface ExternalMailEnvironment {
  EXTERNAL_SMTP_HOST?: string;
  EXTERNAL_SMTP_PORT?: string;
  EXTERNAL_SMTP_SECURE?: string;
  EXTERNAL_SMTP_USER?: string;
  EXTERNAL_SMTP_PASSWORD?: string;
  EXTERNAL_MAIL_FROM?: string;
}

// STARTTLS, como Gmail y la mayoría de proveedores
const DEFAULT_EXTERNAL_PORT = 587;
const PREFIX = 'EXTERNAL_SMTP_';

export function parseExternalMailConfig(
  env: ExternalMailEnvironment,
): ExternalMailConfig | null {
  const host = env.EXTERNAL_SMTP_HOST?.trim();
  if (!host) {
    return null;
  }
  if (!env.EXTERNAL_MAIL_FROM) {
    throw new Error('EXTERNAL_MAIL_FROM is required with EXTERNAL_SMTP_HOST');
  }
  return {
    smtp: parseSmtpSettings(
      {
        host,
        port: env.EXTERNAL_SMTP_PORT,
        secure: env.EXTERNAL_SMTP_SECURE,
        user: env.EXTERNAL_SMTP_USER,
        password: env.EXTERNAL_SMTP_PASSWORD,
      },
      { prefix: PREFIX, host, port: DEFAULT_EXTERNAL_PORT },
    ),
    from: env.EXTERNAL_MAIL_FROM,
  };
}
