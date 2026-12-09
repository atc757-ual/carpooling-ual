import type { MailConfig } from '../../config/mail.config';
import { createMailSender } from './mail.module';
import { MemoryMailSender } from './memory-mail-sender';
import { RoutingMailSender } from './routing-mail-sender';
import { SmtpMailSender } from './smtp-mail-sender';

const CONFIG: MailConfig = {
  transport: 'smtp',
  from: 'Carpooling UAL <no-reply@carpooling-ual.local>',
  supportTo: 'soporte@carpooling-ual.local',
  publicWebUrl: 'http://localhost:4200',
  smtp: { host: 'localhost', port: 1025, secure: false, auth: null },
  external: null,
};

const EXTERNAL = {
  smtp: {
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    auth: { user: 'ana@gmail.com', pass: 'test-only-password' },
  },
  from: 'Carpooling UAL <ana@gmail.com>',
};

describe('createMailSender', () => {
  const isOff = () => Promise.resolve({ isOn: false, recipients: [] });

  it('sends by SMTP by default', () => {
    expect(createMailSender(CONFIG, isOff)).toBeInstanceOf(SmtpMailSender);
  });

  it('keeps the emails in memory for the tests, even with the external server', () => {
    expect(
      createMailSender(
        { ...CONFIG, transport: 'memory', external: EXTERNAL },
        isOff,
      ),
    ).toBeInstanceOf(MemoryMailSender);
  });

  it('chooses the server of each email when there is an external one', () => {
    expect(
      createMailSender({ ...CONFIG, external: EXTERNAL }, isOff),
    ).toBeInstanceOf(RoutingMailSender);
  });
});

describe('RoutingMailSender', () => {
  const mail = { subject: 's', text: 't', html: 'h' };
  let local: MemoryMailSender;
  let external: MemoryMailSender;
  let isOn: boolean;
  let sender: RoutingMailSender;

  beforeEach(() => {
    local = new MemoryMailSender();
    external = new MemoryMailSender();
    isOn = false;
    // Los ajustes ya guardan la lista en minúsculas
    sender = new RoutingMailSender(local, external, () =>
      Promise.resolve({ isOn, recipients: ['ana@gmail.com'] }),
    );
  });

  it('sends everything by the usual server while the setting is off', async () => {
    await sender.send({ ...mail, to: 'ana@gmail.com' });

    expect(local.sentTo('ana@gmail.com')).toHaveLength(1);
    expect(external.sentTo('ana@gmail.com')).toHaveLength(0);
    await expect(sender.deliveryFor('ana@gmail.com')).resolves.toBe('local');
  });

  it('sends by the external server only to the allowed addresses', async () => {
    isOn = true;

    await sender.send({ ...mail, to: ' ANA@gmail.com ' });
    await sender.send({ ...mail, to: 'lucia@ual.es' });

    expect(external.sentTo(' ANA@gmail.com ')).toHaveLength(1);
    expect(local.sentTo('lucia@ual.es')).toHaveLength(1);
    expect(external.sentTo('lucia@ual.es')).toHaveLength(0);
    await expect(sender.deliveryFor('lucia@ual.es')).resolves.toBe('local');
  });
});

describe('MemoryMailSender', () => {
  it('returns the emails of an address, the last one included', async () => {
    const sender = new MemoryMailSender();
    const mail = { subject: 's', text: 't', html: 'h' };

    await sender.send({ ...mail, to: 'ana@ual.es', subject: 'first' });
    await sender.send({ ...mail, to: 'bob@ual.es' });
    await sender.send({ ...mail, to: 'Ana@UAL.es', subject: 'second' });

    expect(sender.sentTo('ana@ual.es').map(({ subject }) => subject)).toEqual([
      'first',
      'second',
    ]);
    expect(sender.lastSentTo('ANA@ual.es')?.subject).toBe('second');
    expect(sender.lastSentTo('nobody@ual.es')).toBeUndefined();
  });
});
