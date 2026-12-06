import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { AuditService } from '../../audit/audit.service';
import { PlatformSetting } from './entities/platform-setting.entity';

// Los ajustes de la plataforma, con su tipo. Cada uno es una fila de
// platform_settings (su clave, en SETTING_KEYS)
export interface PlatformSettings {
  // Publicar varios días a la vez (viajes recurrentes, opción A)
  multiDayPublishing: boolean;
  // Minutos de espera a partir de los que el gemelo avisa al pasajero de que
  // su conductor llega tarde (PR B; el director fija la cifra)
  delayThresholdMin: number;
  // Plazas que puede pedir un pasajero en una solicitud (1: solo la suya)
  maxSeatsPerRequest: number;
}

// Los límites del umbral del retraso (los valida el DTO)
export const MIN_DELAY_THRESHOLD_MIN = 1;
export const MAX_DELAY_THRESHOLD_MIN = 30;

// Los límites de las plazas por solicitud (los valida el DTO): como mucho,
// las que admite pedir una solicitud (con acompañantes)
export const MIN_SEATS_PER_REQUEST = 1;
export const MAX_SEATS_PER_REQUEST = 4;

// Los ajustes y su último cambio (el más reciente de cualquiera de ellos;
// sin fecha si nadie los ha cambiado desde la migración, y sin quién si su
// cuenta ya no existe)
export interface PlatformSettingsState {
  settings: PlatformSettings;
  updatedAt: Date | null;
  updatedBy: string | null;
}

type SettingName = keyof PlatformSettings;
type SettingValue = PlatformSettings[SettingName];

const SETTING_KEYS: Record<SettingName, string> = {
  multiDayPublishing: 'multi_day_publishing',
  delayThresholdMin: 'delay_threshold_min',
  maxSeatsPerRequest: 'max_seats_per_request',
};

// El valor si la fila falta o no es del tipo esperado: el más prudente
const DEFAULTS: PlatformSettings = {
  multiDayPublishing: false,
  delayThresholdMin: 5,
  maxSeatsPerRequest: 1,
};

const SETTING_NAMES = Object.keys(SETTING_KEYS) as SettingName[];

// Ajustes de la plataforma: los lee cualquiera (la app, para saber qué
// enseña; otros módulos, para aplicarlos) y los cambia el administrador.
// Cada cambio queda en la auditoría, en la misma transacción
@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(PlatformSetting)
    private readonly settingsRepository: Repository<PlatformSetting>,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<PlatformSettings> {
    return (await this.getState()).settings;
  }

  async getState(): Promise<PlatformSettingsState> {
    const rows = await this.settingsRepository.findBy({
      key: In(Object.values(SETTING_KEYS)),
    });
    return toState(rows);
  }

  // Cambia los ajustes que llegan (los demás siguen igual). Solo registra
  // en la auditoría los que cambian de verdad
  async update(
    adminId: string,
    change: Partial<PlatformSettings>,
  ): Promise<PlatformSettingsState> {
    await this.settingsRepository.manager.transaction(async (manager) => {
      const names = SETTING_NAMES.filter((name) => change[name] !== undefined);
      await names.reduce<Promise<void>>(
        (chain, name) =>
          chain.then(() =>
            this.updateOne(manager, {
              adminId,
              name,
              value: change[name] as SettingValue,
            }),
          ),
        Promise.resolve(),
      );
    });
    return this.getState();
  }

  private async updateOne(
    manager: EntityManager,
    {
      adminId,
      name,
      value,
    }: { adminId: string; name: SettingName; value: SettingValue },
  ): Promise<void> {
    const key = SETTING_KEYS[name];
    const row = await manager.findOne(PlatformSetting, {
      where: { key },
      lock: { mode: 'pessimistic_write' },
    });
    const previous = row === null ? DEFAULTS[name] : valueOf(name, row);
    if (previous === value) {
      return;
    }
    await manager.save(
      manager.create(PlatformSetting, {
        key,
        value,
        updatedAt: new Date(),
        updatedBy: adminId,
      }),
    );
    await this.audit.record(manager, {
      adminId,
      action: 'setting.changed',
      targetUserId: null,
      details: { setting: name, previous, value },
    });
  }
}

function valueOf(name: SettingName, row: PlatformSetting): SettingValue {
  return typeof row.value === typeof DEFAULTS[name]
    ? (row.value as SettingValue)
    : DEFAULTS[name];
}

function toState(rows: PlatformSetting[]): PlatformSettingsState {
  const settings = Object.fromEntries(
    SETTING_NAMES.map((name) => {
      const row = rows.find(({ key }) => key === SETTING_KEYS[name]);
      return [name, row === undefined ? DEFAULTS[name] : valueOf(name, row)];
    }),
  ) as unknown as PlatformSettings;
  const changes = rows.filter(
    (row): row is PlatformSetting & { updatedAt: Date } =>
      row.updatedAt !== null,
  );
  const latest = changes.reduce<(typeof changes)[number] | undefined>(
    (newest, row) =>
      newest === undefined || row.updatedAt > newest.updatedAt ? row : newest,
    undefined,
  );
  return {
    settings,
    updatedAt: latest?.updatedAt ?? null,
    updatedBy: latest?.updatedBy ?? null,
  };
}
