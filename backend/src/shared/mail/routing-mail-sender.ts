import { Logger } from '@nestjs/common';
import { MailMessage, MailSender } from './mail-sender';

// local: el servidor de siempre (SMTP_*). external: el real de las pruebas
// (EXTERNAL_SMTP_*)
export type MailDelivery = 'local' | 'external';

// Lo que decide el panel: si los correos reales están encendidos y las
// únicas direcciones que reciben por el servidor real
export interface ExternalMailPolicy {
  isOn: boolean;
  recipients: string[];
}

// Envía cada correo por el servidor de siempre (Mailpit en desarrollo) o por
// el real de las pruebas: por el real solo si el administrador lo ha
// encendido en el panel Y la dirección está en su lista. Se lee en cada
// envío, así un cambio vale al momento y en todos los procesos
export class RoutingMailSender extends MailSender {
  private readonly logger = new Logger(RoutingMailSender.name);

  constructor(
    private readonly local: MailSender,
    private readonly external: MailSender,
    private readonly getPolicy: () => Promise<ExternalMailPolicy>,
  ) {
    super();
  }

  async send(message: MailMessage): Promise<void> {
    const delivery = await this.deliveryFor(message.to);
    const sender = delivery === 'external' ? this.external : this.local;
    await sender.send(message);
    // Para saber por dónde salió cada correo mientras se prueba: el asunto y
    // el servidor, sin la dirección (dato personal)
    this.logger.log(
      `Email "${message.subject}" sent by the ${delivery} server`,
    );
  }

  // Por qué servidor sale un correo a esa dirección
  async deliveryFor(to: string): Promise<MailDelivery> {
    const { isOn, recipients } = await this.getPolicy();
    const address = to.trim().toLowerCase();
    return isOn && recipients.some((recipient) => recipient === address)
      ? 'external'
      : 'local';
  }
}
