import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Entorno de la demo (solo para desarrollo, nunca en producción). Se importa
// lo PRIMERO en cada comando de la demo, antes que la app: cambia la base de
// datos por la de la demo y apaga todo lo que podría salir fuera (correo y
// push), para que la demo no escriba a nadie ni toque la base de datos normal
// ni el gemelo que alimentan las simulaciones.
const ENV_FILES = [
  join(__dirname, '..', '..', '.env'),
  join(__dirname, '..', '..', '..', '.env'),
];
const envFile = ENV_FILES.find((file) => existsSync(file));
if (envFile !== undefined) {
  // No sustituye las variables que ya existen
  process.loadEnvFile(envFile);
}

// Nunca en producción
if (process.env.NODE_ENV === 'production') {
  throw new Error('The demo commands are for development only');
}

export const DEMO_DATABASE_NAME =
  process.env.DEMO_DATABASE_NAME ?? 'carpooling_demo';

// Salvaguarda: los comandos de la demo borran y crean su base de datos, así
// que solo trabajan con una cuyo nombre acabe en _demo
if (!/^[a-z0-9_]+_demo$/.test(DEMO_DATABASE_NAME)) {
  throw new Error(
    `DEMO_DATABASE_NAME must end with _demo (got "${DEMO_DATABASE_NAME}")`,
  );
}

const baseUrl = process.env.DATABASE_URL;
if (baseUrl === undefined || baseUrl === '') {
  throw new Error('DATABASE_URL is required to locate the demo database');
}

// La misma conexión que la normal, con otra base de datos
export function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

export const DEMO_DATABASE_URL = withDatabase(baseUrl, DEMO_DATABASE_NAME);
// Para borrar y crear la de la demo hay que conectarse a otra
export const MAINTENANCE_DATABASE_URL = withDatabase(baseUrl, 'postgres');

process.env.DATABASE_URL = DEMO_DATABASE_URL;
// Correo en memoria, sin el SMTP externo, y sin push
process.env.MAIL_TRANSPORT = 'memory';
process.env.EXTERNAL_SMTP_HOST = '';
process.env.FIREBASE_SERVICE_ACCOUNT_PATH = '';
// Una posición cada 3 s, para que el coche se mueva con fluidez en el vídeo
process.env.POSITION_MIN_INTERVAL_SECONDS = '3';
