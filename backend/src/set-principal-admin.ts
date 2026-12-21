import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { PrincipalAdminService } from './modules/users/principal-admin.service';
import { BusinessError } from './shared/errors/business-error';

// npm run set-principal-admin -- --email=ana@ual.es
// Pasa el papel de administrador principal a otro administrador activo. Solo
// puede hacerlo quien tiene acceso al servidor; el anterior sigue siendo
// administrador
const USAGE = 'Uso: npm run set-principal-admin -- --email=ana@ual.es';

async function setPrincipalAdmin(): Promise<void> {
  const { values } = parseArgs({ options: { email: { type: 'string' } } });
  if (!values.email) {
    fail(USAGE);
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  try {
    const isTransferred = await app
      .get(PrincipalAdminService)
      .transferTo(values.email);
    process.stdout.write(
      isTransferred
        ? `Administrador principal: ${values.email}\n`
        : `${values.email} ya era el administrador principal\n`,
    );
  } catch (error) {
    if (!(error instanceof BusinessError)) {
      throw error;
    }
    fail(`No se ha cambiado el administrador principal: ${error.message}`);
  } finally {
    await app.close();
  }
}

function fail(message: string): void {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

void setPrincipalAdmin();
