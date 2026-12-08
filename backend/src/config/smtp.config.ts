// Un servidor SMTP: el de siempre (SMTP_*, Mailpit en desarrollo) o el real
// de las pruebas (EXTERNAL_SMTP_*). Se valida al arrancar, como el resto

export interface SmtpSettings {
  host: string;
  port: number;
  // true: conexión cifrada desde el principio (puerto 465). false: se cifra
  // después si el servidor lo permite (STARTTLS, puerto 587) o, con Mailpit,
  // sin cifrar (solo en local)
  secure: boolean;
  // Usuario y contraseña del servidor SMTP; Mailpit no los necesita
  auth: { user: string; pass: string } | null;
}

// Las variables de un servidor SMTP, ya sin su prefijo
export interface SmtpEnvironment {
  host?: string;
  port?: string;
  secure?: string;
  user?: string;
  password?: string;
}

const MAX_PORT = 65535;

// Lo que falta, de defaults. El prefijo solo sirve para que el error diga qué
// variable está mal (p. ej. SMTP_PORT o EXTERNAL_SMTP_PORT)
export function parseSmtpSettings(
  env: SmtpEnvironment,
  defaults: { prefix: string; host: string; port: number },
): SmtpSettings {
  return {
    host: env.host || defaults.host,
    port: parseSmtpPort(env.port, defaults),
    secure: parseSecure(env.secure, defaults.prefix),
    auth: parseAuth(env, defaults.prefix),
  };
}

function parseSmtpPort(
  rawPort: string | undefined,
  defaults: { prefix: string; port: number },
): number {
  if (rawPort === undefined || rawPort === '') {
    return defaults.port;
  }
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > MAX_PORT) {
    throw new Error(
      `Invalid ${defaults.prefix}PORT "${rawPort}": expected 1-${MAX_PORT}`,
    );
  }
  return port;
}

function parseSecure(rawValue: string | undefined, prefix: string): boolean {
  if (rawValue === undefined || rawValue === '') {
    return false;
  }
  if (rawValue !== 'true' && rawValue !== 'false') {
    throw new Error(
      `Invalid ${prefix}SECURE "${rawValue}": expected true or false`,
    );
  }
  return rawValue === 'true';
}

// Los dos o ninguno: con solo uno, el servidor rechazaría todos los envíos y
// es mejor saberlo al arrancar
function parseAuth(
  { user, password }: SmtpEnvironment,
  prefix: string,
): SmtpSettings['auth'] {
  if (!user && !password) {
    return null;
  }
  if (!user || !password) {
    throw new Error(`${prefix}USER and ${prefix}PASSWORD must be set together`);
  }
  return { user, pass: password };
}
