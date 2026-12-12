// Lectura y validación de las variables de entorno (.env).
// Las variables siempre llegan como texto: aquí se convierten al tipo correcto
// y se validan al arrancar, para que un valor erróneo falle con un mensaje claro
// en lugar de provocar errores confusos más tarde.

import { MailConfig, parseMailConfig } from './mail.config';
import { parsePushConfig, PushConfig } from './push.config';
import { parseSmsConfig, SmsConfig } from './sms.config';

// Forma de la configuración que usa el resto de la aplicación
// (se lee con ConfigService, p. ej. configService.get('port')).
interface AppConfig {
  port: number;
  databaseUrl: string;
  jwt: { secret: string; accessTtlMinutes: number } & SessionLifetime;
  totpEncryptionKey: string;
  adminTotpRequired: boolean;
  allowedEmailDomains: string[];
  apiDocsEnabled: boolean;
  calibrationSynthetic: boolean;
  logFormat: LogFormat;
  osrmUrl: string;
  aemetApiKey: string | null;
  positionMinIntervalSeconds: number;
  mail: MailConfig;
  sms: SmsConfig;
  push: PushConfig;
}

// Duración de la sesión (token de renovación), en días
interface SessionLifetime {
  refreshTtlDays: number;
  sessionMaxDays: number;
}

// Variable de entorno numérica: entero entre 1 y max, con valor por defecto
interface IntegerSetting {
  name: string;
  defaultValue: number;
  max: number;
}

const DEFAULT_PORT = 3000;
const MAX_PORT = 65535;
const POSTGRES_PROTOCOLS = new Set(['postgres:', 'postgresql:']);
const MIN_SECRET_LENGTH = 32;
const ACCESS_TTL_MINUTES: IntegerSetting = {
  name: 'JWT_ACCESS_TTL_MINUTES',
  defaultValue: 15,
  max: 24 * 60,
};
const REFRESH_TTL_DAYS: IntegerSetting = {
  name: 'JWT_REFRESH_TTL_DAYS',
  defaultValue: 7,
  max: 90,
};
const SESSION_MAX_DAYS: IntegerSetting = {
  name: 'JWT_SESSION_MAX_DAYS',
  defaultValue: 30,
  max: 365,
};
const POSITION_MIN_INTERVAL_SECONDS: IntegerSetting = {
  name: 'POSITION_MIN_INTERVAL_SECONDS',
  defaultValue: 10,
  max: 300,
};
const DEFAULT_EMAIL_DOMAINS = 'ual.es,inlumine.ual.es';
const DEFAULT_OSRM_URL = 'http://localhost:5000';
const HTTP_PROTOCOLS = new Set(['http:', 'https:']);
// Al menos dos partes separadas por puntos: "ual.es", "inlumine.ual.es"
const DOMAIN_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

// PORT es opcional: si no se indica, se usa el 3000.
export function parsePort(rawPort: string | undefined): number {
  if (rawPort === undefined || rawPort === '') {
    return DEFAULT_PORT;
  }

  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > MAX_PORT) {
    throw new Error(`Invalid PORT "${rawPort}": expected 1-${MAX_PORT}`);
  }
  return port;
}

// DATABASE_URL es obligatoria y no tiene valor por defecto: así el backend nunca
// se conecta en silencio a una base de datos equivocada ni hay credenciales en
// el código. Formato: postgresql://<usuario>:<contraseña>@<servidor>:<puerto>/<base_de_datos>
export function parseDatabaseUrl(rawUrl: string | undefined): string {
  if (rawUrl === undefined || rawUrl === '') {
    throw new Error('DATABASE_URL is required');
  }

  // URL.canParse evita que new URL() lance su propio error con textos que no son URL
  const url = URL.canParse(rawUrl) ? new URL(rawUrl) : undefined;
  if (url === undefined || !POSTGRES_PROTOCOLS.has(url.protocol)) {
    throw new Error(
      'Invalid DATABASE_URL: expected postgresql://user:password@host:port/database',
    );
  }
  return rawUrl;
}

// JWT_SECRET es la llave con la que se firman los tokens: quien la conozca
// puede fabricar tokens válidos. Es obligatoria (nunca hay una llave conocida
// escrita en el código) y debe ser larga para que no se pueda adivinar.
export function parseJwtSecret(rawSecret: string | undefined): string {
  return parseSecret('JWT_SECRET', rawSecret);
}

// TOTP_ENCRYPTION_KEY cifra los secretos del doble factor en la base de datos.
// Es otra llave, distinta de JWT_SECRET, para poder cambiar esa sin dejar sin
// doble factor a los administradores
export function parseTotpEncryptionKey(rawKey: string | undefined): string {
  return parseSecret('TOTP_ENCRYPTION_KEY', rawKey);
}

// ADMIN_TOTP_REQUIRED: un administrador no entra en el panel hasta activar el
// doble factor. Encendido por defecto: solo se apaga en desarrollo y en los
// tests. No es un ajuste del panel: quien entrara con una cuenta robada podría
// apagarlo
export function parseAdminTotpRequired(rawValue: string | undefined): boolean {
  if (rawValue === undefined || rawValue === '') {
    return true;
  }
  if (rawValue !== 'true' && rawValue !== 'false') {
    throw new Error(
      `Invalid ADMIN_TOTP_REQUIRED "${rawValue}": expected true or false`,
    );
  }
  return rawValue === 'true';
}

function parseSecret(name: string, rawSecret: string | undefined): string {
  if (rawSecret === undefined || rawSecret === '') {
    throw new Error(`${name} is required`);
  }
  if (rawSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `${name} is too short: expected at least ${MIN_SECRET_LENGTH} characters`,
    );
  }
  return rawSecret;
}

// Duración del token de acceso en minutos (por defecto 15). Es corta a
// propósito: la sesión se mantiene con el token de renovación.
export function parseAccessTokenTtl(rawMinutes: string | undefined): number {
  return parseIntegerSetting(rawMinutes, ACCESS_TTL_MINUTES);
}

// Duración de la sesión, deslizante y con tope:
// - JWT_REFRESH_TTL_DAYS (por defecto 7): cada renovación da estos días más;
//   si no se usa la app en ese tiempo, hay que volver a iniciar sesión.
// - JWT_SESSION_MAX_DAYS (por defecto 30): máximo desde el login, aunque se
//   use a diario; así un token robado no se puede mantener vivo para siempre.
export function parseSessionLifetime(
  rawRefreshDays: string | undefined,
  rawMaxDays: string | undefined,
): SessionLifetime {
  const refreshTtlDays = parseIntegerSetting(rawRefreshDays, REFRESH_TTL_DAYS);
  const sessionMaxDays = parseIntegerSetting(rawMaxDays, SESSION_MAX_DAYS);
  if (sessionMaxDays < refreshTtlDays) {
    throw new Error(
      `Invalid JWT_SESSION_MAX_DAYS "${rawMaxDays}": must be at least JWT_REFRESH_TTL_DAYS (${refreshTtlDays})`,
    );
  }
  return { refreshTtlDays, sessionMaxDays };
}

function parseIntegerSetting(
  rawValue: string | undefined,
  setting: IntegerSetting,
): number {
  if (rawValue === undefined || rawValue === '') {
    return setting.defaultValue;
  }

  const value = Number(rawValue);
  if (!Number.isInteger(value) || value < 1 || value > setting.max) {
    throw new Error(
      `Invalid ${setting.name} "${rawValue}": expected 1-${setting.max}`,
    );
  }
  return value;
}

// Dominios de correo con los que se permite registrarse (separados por comas).
// Por defecto, los de la UAL: personal (ual.es) y estudiantes (inlumine.ual.es).
export function parseEmailDomains(rawDomains: string | undefined): string[] {
  const domains = (rawDomains || DEFAULT_EMAIL_DOMAINS)
    .split(',')
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => domain !== '');

  const invalidDomain = domains.find((domain) => !DOMAIN_PATTERN.test(domain));
  if (domains.length === 0 || invalidDomain !== undefined) {
    throw new Error(
      `Invalid ALLOWED_EMAIL_DOMAINS "${rawDomains}": expected e.g. ual.es,inlumine.ual.es`,
    );
  }
  return domains;
}

// API_DOCS_ENABLED: publica la documentación interactiva (Swagger UI) en
// /api/docs. Activada por defecto; se puede apagar en producción con "false"
export function parseApiDocsEnabled(rawValue: string | undefined): boolean {
  if (rawValue === undefined || rawValue === '') {
    return true;
  }
  if (rawValue !== 'true' && rawValue !== 'false') {
    throw new Error(
      `Invalid API_DOCS_ENABLED "${rawValue}": expected true or false`,
    );
  }
  return rawValue === 'true';
}

// CALIBRATION_SYNTHETIC: el informe de calibración del gemelo rellena los días
// sin recogidas reales con cifras sintéticas, marcadas (demostración). Apagado
// por defecto; nunca en producción
export function parseCalibrationSynthetic(
  rawValue: string | undefined,
): boolean {
  if (rawValue === undefined || rawValue === '') {
    return false;
  }
  if (rawValue !== 'true' && rawValue !== 'false') {
    throw new Error(
      'Invalid CALIBRATION_SYNTHETIC "' +
        rawValue +
        '": expected true or false',
    );
  }
  return rawValue === 'true';
}

// LOG_FORMAT: «text» (por defecto, legible en la consola de desarrollo) o
// «json» (una línea JSON por mensaje, para que la lea Loki: observabilidad)
export type LogFormat = 'text' | 'json';

export function parseLogFormat(rawValue: string | undefined): LogFormat {
  if (rawValue === undefined || rawValue === '') {
    return 'text';
  }
  if (rawValue !== 'text' && rawValue !== 'json') {
    throw new Error(`Invalid LOG_FORMAT "${rawValue}": expected text or json`);
  }
  return rawValue;
}
// AEMET_API_KEY: clave de AEMET OpenData para el tiempo de la simulación
// diaria. Sin clave, los días se simulan sin tiempo (no_weather)
export function parseAemetApiKey(rawKey: string | undefined): string | null {
  const key = rawKey?.trim() ?? '';
  return key === '' ? null : key;
}

// OSRM_URL: dirección del motor de rutas OSRM (DP-02). Por defecto, el de
// Docker Compose en local. Si no responde, el backend estima las rutas
export function parseOsrmUrl(rawUrl: string | undefined): string {
  if (rawUrl === undefined || rawUrl === '') {
    return DEFAULT_OSRM_URL;
  }
  const url = URL.canParse(rawUrl) ? new URL(rawUrl) : undefined;
  if (url === undefined || !HTTP_PROTOCOLS.has(url.protocol)) {
    throw new Error(
      `Invalid OSRM_URL "${rawUrl}": expected e.g. http://localhost:5000`,
    );
  }
  return rawUrl;
}

// POSITION_MIN_INTERVAL_SECONDS (por defecto 10): segundos mínimos entre dos
// posiciones del conductor durante el viaje. Fija la frecuencia con la que se
// actualiza el Gemelo Digital (DP-04, aún abierta: por eso es configurable)
export function parsePositionMinInterval(
  rawSeconds: string | undefined,
): number {
  return parseIntegerSetting(rawSeconds, POSITION_MIN_INTERVAL_SECONDS);
}

// La llama ConfigModule (en app.module.ts) una vez al arrancar.
export function loadConfiguration(): AppConfig {
  return {
    port: parsePort(process.env.PORT),
    databaseUrl: parseDatabaseUrl(process.env.DATABASE_URL),
    jwt: {
      secret: parseJwtSecret(process.env.JWT_SECRET),
      accessTtlMinutes: parseAccessTokenTtl(process.env.JWT_ACCESS_TTL_MINUTES),
      ...parseSessionLifetime(
        process.env.JWT_REFRESH_TTL_DAYS,
        process.env.JWT_SESSION_MAX_DAYS,
      ),
    },
    totpEncryptionKey: parseTotpEncryptionKey(process.env.TOTP_ENCRYPTION_KEY),
    adminTotpRequired: parseAdminTotpRequired(process.env.ADMIN_TOTP_REQUIRED),
    allowedEmailDomains: parseEmailDomains(process.env.ALLOWED_EMAIL_DOMAINS),
    apiDocsEnabled: parseApiDocsEnabled(process.env.API_DOCS_ENABLED),
    calibrationSynthetic: parseCalibrationSynthetic(
      process.env.CALIBRATION_SYNTHETIC,
    ),
    logFormat: parseLogFormat(process.env.LOG_FORMAT),
    osrmUrl: parseOsrmUrl(process.env.OSRM_URL),
    aemetApiKey: parseAemetApiKey(process.env.AEMET_API_KEY),
    positionMinIntervalSeconds: parsePositionMinInterval(
      process.env.POSITION_MIN_INTERVAL_SECONDS,
    ),
    mail: parseMailConfig(process.env),
    sms: parseSmsConfig(process.env),
    push: parsePushConfig(process.env),
  };
}
