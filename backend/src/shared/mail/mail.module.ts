import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MailConfig } from '../../config/mail.config';
import { SettingsModule } from '../../modules/settings/settings.module';
import { SettingsService } from '../../modules/settings/settings.service';
import { MailSender } from './mail-sender';
import { MemoryMailSender } from './memory-mail-sender';
import { ExternalMailPolicy, RoutingMailSender } from './routing-mail-sender';
import { SmtpMailSender } from './smtp-mail-sender';

// Elige al arrancar cómo se envían los correos (MAIL_TRANSPORT): por SMTP o,
// en los tests, a un buzón en memoria. Con el servidor SMTP real de las
// pruebas en el .env (EXTERNAL_SMTP_*), cada correo sale por el de siempre o
// por el real según los ajustes del panel (getPolicy)
export function createMailSender(
  config: MailConfig,
  getPolicy: () => Promise<ExternalMailPolicy>,
): MailSender {
  if (config.transport === 'memory') {
    return new MemoryMailSender();
  }
  const local = new SmtpMailSender(config.smtp, config.from);
  if (config.external === null) {
    return local;
  }
  return new RoutingMailSender(
    local,
    new SmtpMailSender(config.external.smtp, config.external.from),
    getPolicy,
  );
}

@Module({
  imports: [SettingsModule],
  providers: [
    {
      provide: MailSender,
      inject: [ConfigService, SettingsService],
      useFactory: (configService: ConfigService, settings: SettingsService) =>
        createMailSender(
          configService.getOrThrow<MailConfig>('mail'),
          async () => {
            const current = await settings.get();
            return {
              isOn: current.externalMailDelivery,
              recipients: current.externalMailRecipients,
            };
          },
        ),
    },
  ],
  exports: [MailSender],
})
export class MailModule {}
