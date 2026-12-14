import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';

// Solo puede haber un administrador principal en la base de datos y los tests
// van en paralelo: todos usan el que haya (el del seed). En una base sin seed
// (la del CI) se crea uno, que se queda
const FALLBACK_EMAIL = 'principal-admin-e2e@ual.es';

export async function getPrincipalAdminId(
  dataSource: DataSource,
): Promise<string> {
  await dataSource.query(
    `WITH fallback AS (
       INSERT INTO users (first_name, last_name, email, password_hash)
       SELECT 'Principal', 'Prueba', $1, 'hash'
        WHERE NOT EXISTS (SELECT 1 FROM admin_profiles WHERE is_principal)
       ON CONFLICT DO NOTHING
       RETURNING id
     )
     INSERT INTO admin_profiles (user_id, is_principal)
     SELECT id, true FROM fallback
     ON CONFLICT DO NOTHING`,
    [FALLBACK_EMAIL],
  );
  const [{ id }] = await dataSource.query<{ id: string }[]>(
    'SELECT user_id AS id FROM admin_profiles WHERE is_principal',
  );
  return id;
}

// Su token de acceso, sin iniciar sesión: el test no sabe su contraseña
export async function getPrincipalAdminToken(
  app: INestApplication,
): Promise<string> {
  const sub = await getPrincipalAdminId(app.get(DataSource));
  return app
    .get(JwtService, { strict: false })
    .signAsync({ sub, profiles: ['admin'] });
}
