import type { AppLanguage } from '../../../shared/i18n/app-language';
import { translate } from '../../../shared/i18n/translate';
import { escapeHtml } from '../../../shared/mail/escape-html';
import type { MailMessage } from '../../../shared/mail/mail-sender';

interface TotpResetMailData {
  to: string;
  // El nombre de pila de quien lo recibe
  name: string;
  language: AppLanguage;
}

// A un administrador cuando el principal restablece su doble factor: qué tiene
// que hacer y qué hacer si no lo ha pedido. Sin el motivo, que queda en la
// auditoría
export function buildTotpResetMail({
  to,
  name,
  language,
}: TotpResetMailData): MailMessage {
  const t = (key: string) => translate(language, `mail.totpReset.${key}`);
  const greeting = translate(language, 'mail.greeting', { name });
  const text = [greeting, '', t('what'), '', t('next'), '', t('warning')].join(
    '\n',
  );
  const html = `<div style="font-family: Arial, sans-serif; color: #1a1a1a; max-width: 480px">
  <p>${escapeHtml(greeting)}</p>
  <p>${t('what')}</p>
  <p>${t('next')}</p>
  <p><strong>${t('warning')}</strong></p>
</div>`;
  return { to, subject: t('subject'), text, html };
}
