import { ExternalMailNotConfiguredError } from './errors/external-mail-not-configured.error';
import { PlatformSetting } from './entities/platform-setting.entity';
import { SettingsService } from './settings.service';

// Lo que no se puede provocar contra la base de datos real (una fila que
// falta o con un valor de otro tipo). El resto, en test/settings.e2e-spec.ts
describe('SettingsService', () => {
  const manager = {
    findOne: jest.fn(),
    create: jest.fn((_entity: unknown, values: object) => values),
    save: jest.fn(),
  };
  const repository = {
    findBy: jest.fn(),
    manager: {
      transaction: jest.fn((work: (m: typeof manager) => Promise<void>) =>
        work(manager),
      ),
    },
  };
  const audit = { record: jest.fn() };
  // El .env, sin el servidor SMTP real salvo en sus tests
  const mailConfig: { external: object | null } = { external: null };
  const config = { getOrThrow: jest.fn(() => mailConfig) };
  const service = new SettingsService(
    repository as never,
    audit,
    config as never,
  );

  const DEFAULTS = {
    multiDayPublishing: false,
    delayThresholdMin: 5,
    maxSeatsPerRequest: 1,
    externalMailDelivery: false,
    externalMailRecipients: [],
    dailySimulation: false,
    dailySimulationScenario: 'S1',
    dailySimulationTimeWindowMin: 0,
    searchRangeControl: 'question',
  };

  function row(value: unknown, updatedAt: Date | null = null): PlatformSetting {
    return { key: 'multi_day_publishing', value, updatedAt, updatedBy: null };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    repository.findBy.mockResolvedValue([]);
    mailConfig.external = null;
  });

  it('keeps the safest value when the row is missing or of another type', async () => {
    await expect(service.get()).resolves.toEqual(DEFAULTS);

    repository.findBy.mockResolvedValue([row('yes')]);
    await expect(service.get()).resolves.toEqual(DEFAULTS);
  });

  it('gives the last change, even when its admin no longer exists', async () => {
    const changedAt = new Date('2026-11-24T10:00:00Z');
    repository.findBy.mockResolvedValue([row(true, changedAt)]);

    await expect(service.getState()).resolves.toEqual({
      settings: { ...DEFAULTS, multiDayPublishing: true },
      updatedAt: changedAt,
      updatedBy: null,
    });
  });

  it('creates the row of a missing setting when it changes, and audits it', async () => {
    manager.findOne.mockResolvedValue(null);

    await service.update('admin-1', { multiDayPublishing: true });

    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'multi_day_publishing',
        value: true,
        updatedBy: 'admin-1',
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(manager, {
      adminId: 'admin-1',
      action: 'setting.changed',
      targetUserId: null,
      details: {
        setting: 'multiDayPublishing',
        previous: false,
        value: true,
      },
    });
  });

  it('reads and changes the delay threshold, a number', async () => {
    repository.findBy.mockResolvedValue([
      {
        key: 'delay_threshold_min',
        value: 8,
        updatedAt: null,
        updatedBy: null,
      },
    ]);
    await expect(service.get()).resolves.toEqual({
      ...DEFAULTS,
      delayThresholdMin: 8,
    });

    manager.findOne.mockResolvedValue({ key: 'delay_threshold_min', value: 8 });
    await service.update('admin-1', { delayThresholdMin: 10 });

    expect(audit.record).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        details: { setting: 'delayThresholdMin', previous: 8, value: 10 },
      }),
    );
  });

  describe('external mail', () => {
    it('cannot be turned on without the external SMTP server', async () => {
      expect(service.isExternalMailAvailable()).toBe(false);
      await expect(
        service.update('admin-1', { externalMailDelivery: true }),
      ).rejects.toThrow(ExternalMailNotConfiguredError);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('can always be turned off', async () => {
      manager.findOne.mockResolvedValue({
        key: 'external_mail_delivery',
        value: true,
      });

      await service.update('admin-1', { externalMailDelivery: false });

      expect(manager.save).toHaveBeenCalledWith(
        expect.objectContaining({ value: false }),
      );
    });

    it('is turned on with the server', async () => {
      mailConfig.external = { from: 'Carpooling UAL <ana@gmail.com>' };
      manager.findOne.mockResolvedValue(null);

      await service.update('admin-1', { externalMailDelivery: true });

      expect(service.isExternalMailAvailable()).toBe(true);
      expect(manager.save).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'external_mail_delivery', value: true }),
      );
    });

    it('keeps its recipients in lowercase and without repeats', async () => {
      manager.findOne.mockResolvedValue({
        key: 'external_mail_recipients',
        value: [],
      });

      await service.update('admin-1', {
        externalMailRecipients: [
          ' Ana@Gmail.com',
          'bob@ual.es',
          'ana@gmail.com',
        ],
      });

      expect(audit.record).toHaveBeenCalledWith(
        manager,
        expect.objectContaining({
          details: {
            setting: 'externalMailRecipients',
            previous: [],
            value: ['ana@gmail.com', 'bob@ual.es'],
          },
        }),
      );
    });

    it('does not record the same list again', async () => {
      manager.findOne.mockResolvedValue({
        key: 'external_mail_recipients',
        value: ['ana@gmail.com'],
      });

      await service.update('admin-1', {
        externalMailRecipients: ['ANA@gmail.com'],
      });

      expect(manager.save).not.toHaveBeenCalled();
    });

    it('ignores a stored list that is not a list of addresses', async () => {
      repository.findBy.mockResolvedValue([
        {
          key: 'external_mail_recipients',
          value: 'ana@gmail.com',
          updatedAt: null,
          updatedBy: null,
        },
      ]);

      await expect(service.get()).resolves.toEqual(DEFAULTS);
    });
  });
});
