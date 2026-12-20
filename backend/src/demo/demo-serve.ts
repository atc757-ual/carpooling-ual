// npm run demo:dev
// El backend de siempre, con la base de datos de la demo y sin correo ni push.
// Ocupa el mismo puerto: para antes el npm run dev normal. Solo para desarrollo.
// demo-env va primero: cambia la base de datos antes de que arranque la app
import './demo-env';
import { createRequire } from 'node:module';
import { MigrationExecutor } from 'typeorm';
import dataSource from '../database/data-source';
import { compareMigrations, demoSchemaError } from './demo-schema';

// Con una base creada por otra copia del código, la app arrancaría y fallaría
// después en las consultas. Solo lee: no aplica ninguna migración
async function readSchemaError(): Promise<string | null> {
  await dataSource.initialize();
  try {
    const applied = await new MigrationExecutor(
      dataSource,
    ).getExecutedMigrations();
    return demoSchemaError(
      compareMigrations(
        applied.map(({ name }) => name),
        // El nombre que guarda TypeORM: el propio o, si no tiene, el de la clase
        dataSource.migrations.map(
          (migration) => migration.name ?? migration.constructor.name,
        ),
      ),
    );
  } finally {
    await dataSource.destroy();
  }
}

async function serveDemo(): Promise<void> {
  const schemaError = await readSchemaError();
  if (schemaError !== null) {
    process.stderr.write(`${schemaError}\n`);
    process.exitCode = 1;
    return;
  }
  // main arranca la app al cargarse: se carga aquí, ya comprobada la base
  createRequire(__filename)('../main');
}

serveDemo().catch((error: unknown) => {
  process.stderr.write(`Demo serve failed: ${String(error)}\n`);
  process.exitCode = 1;
});
