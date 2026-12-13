import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { TotpAccountService } from './modules/auth/totp/totp-account.service';

// npm run reset-totp -- --email=ana@ual.es
// Quita el doble factor de un administrador que ha perdido el móvil y los
// códigos de recuperación. Solo puede hacerlo quien tiene acceso al servidor;
// después se entra con la contraseña y se vuelve a activar
const USAGE = 'Uso: npm run reset-totp -- --email=ana@ual.es';

async function resetTotp(): Promise<void> {
  const { values } = parseArgs({ options: { email: { type: 'string' } } });
  if (!values.email) {
    fail(USAGE);
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  try {
    const wasEnabled = await app
      .get(TotpAccountService)
      .resetByEmail(values.email);
    if (wasEnabled) {
      process.stdout.write(`Doble factor quitado: ${values.email}\n`);
    } else {
      fail(`No hay ninguna cuenta con doble factor activado: ${values.email}`);
    }
  } finally {
    await app.close();
  }
}

function fail(message: string): void {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

void resetTotp();
