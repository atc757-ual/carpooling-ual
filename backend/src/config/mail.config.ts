import {
  ExternalMailConfig,
  ExternalMailEnvironment,
  parseExternalMailConfig,
} from './external-mail.config';
import { parseSmtpSettings, type SmtpSettings } from './smtp.config';

export type { SmtpSettings } from './smtp.config';

// Configuración del envío de correos (códigos de verificación y, más adelante,
// de recuperación de contraseña). Se valida al arrancar, como el resto.

// smtp: envío real (en desarrollo, a Mailpit: http://localhost:8025).
// memory: se guardan en memoria y no salen de la aplicación (tests)
type MailTransport = 'smtp' | 'memory';

export interface MailConfig {
  transport: MailTransport;
  // Remitente, p. ej. "Carpooling UAL <no-reply@ual.es>"
  from: string;
  // Buzón que recibe los mensajes de «Ayuda y soporte» (SUPPORT_EMAIL)
  supportTo: string;
  // Dirección pública de la app web (PUBLIC_WEB_URL), para los enlaces de los
  // correos (p. ej. «Valorar el viaje»); sin barra final
  publicWebUrl: string;
  smtp: SmtpSettings;
  // El servidor SMTP real de las pruebas (p. ej. Gmail): solo se usa si el
  // administrador lo enciende en el panel; null si el .env no lo tiene
  external: ExternalMailConfig | null;
}

// Variables de entorno que se leen (para poder probar la función sin tocar
// process.env)
interface MailEnvironment extends ExternalMailEnvironment {
  NODE_ENV?: string;
  MAIL_TRANSPORT?: string;
  MAIL_FROM?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_SECURE?: string;
  SMTP_USER?: string;
  SMTP_PASSWORD?: string;
  SUPPORT_EMAIL?: string;
  PUBLIC_WEB_URL?: string;
}

// Por defecto, el Mailpit de Docker Compose
const DEFAULT_SMTP_HOST = 'localhost';
const DEFAULT_SMTP_PORT = 1025;
const DEFAULT_FROM = 'Carpooling UAL <no-reply@carpooling-ual.local>';
// En desarrollo llega a Mailpit como cualquier otro correo
const DEFAULT_SUPPORT_TO = 'soporte@carpooling-ual.local';
// En desarrollo, el ng serve
const DEFAULT_PUBLIC_WEB_URL = 'http://localhost:4200';

// MAIL_TRANSPORT es opcional: con los tests (Jest pone NODE_ENV=test) los
// correos se quedan en memoria, así el CI no necesita un servidor de correo;
// en el resto de casos se envían por SMTP
export function parseMailConfig(env: MailEnvironment): MailConfig {
  return {
    transport: parseTransport(env.MAIL_TRANSPORT, env.NODE_ENV),
    from: env.MAIL_FROM || DEFAULT_FROM,
    supportTo: env.SUPPORT_EMAIL || DEFAULT_SUPPORT_TO,
    publicWebUrl: withoutTrailingSlash(
      env.PUBLIC_WEB_URL || DEFAULT_PUBLIC_WEB_URL,
    ),
    smtp: parseSmtpSettings(
      {
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        user: env.SMTP_USER,
        password: env.SMTP_PASSWORD,
      },
      { prefix: 'SMTP_', host: DEFAULT_SMTP_HOST, port: DEFAULT_SMTP_PORT },
    ),
    external: parseExternalMailConfig(env),
  };
}

function parseTransport(
  rawTransport: string | undefined,
  nodeEnv: string | undefined,
): MailTransport {
  if (rawTransport === undefined || rawTransport === '') {
    return nodeEnv === 'test' ? 'memory' : 'smtp';
  }
  if (rawTransport !== 'smtp' && rawTransport !== 'memory') {
    throw new Error(
      `Invalid MAIL_TRANSPORT "${rawTransport}": expected smtp or memory`,
    );
  }
  return rawTransport;
}

function withoutTrailingSlash(url: string): string {
  return url.endsWith('/') ? withoutTrailingSlash(url.slice(0, -1)) : url;
}
