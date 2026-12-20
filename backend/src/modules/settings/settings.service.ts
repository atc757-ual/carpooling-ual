import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { AuditService } from '../../audit/audit.service';
import type { MailConfig } from '../../config/mail.config';
import { ExternalMailNotConfiguredError } from './errors/external-mail-not-configured.error';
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
  // Enviar los correos por el servidor SMTP real de las pruebas (p. ej.
  // Gmail), solo a externalMailRecipients; si no, todos van al de siempre
  // (Mailpit en desarrollo)
  externalMailDelivery: boolean;
  // Las únicas direcciones que reciben por el servidor real, en minúsculas y
  // sin repetir (así un aviso a una cuenta del seed no llega a nadie real)
  externalMailRecipients: string[];
  // Simulación diaria (sintética): un día simulado por fecha en el worker,
  // apagada por defecto; se apaga antes de las pruebas con usuarios reales
  dailySimulation: boolean;
  // El escenario que se simula cada día, con su S0 emparejado
  dailySimulationScenario: string;
  // Margen horario de la simulación diaria, en minutos (0: el del escenario).
  // Lo puede proponer una sugerencia del gemelo sin tocar los escenarios
  // S0–S5 (sus réplicas no cambian)
  dailySimulationTimeWindowMin: number;
  // Cómo elige el pasajero el rango de horas en Buscar: una pregunta con la
  // rueda de la hora (question) o una cinta de las 24 h (tape); en las dos, el
  // margen con botones. Está para que el tutor pruebe las dos; cuando elija,
  // se queda una
  searchRangeControl: SearchRangeControl;
}

export const SEARCH_RANGE_CONTROLS = ['question', 'tape'] as const;
export type SearchRangeControl = (typeof SEARCH_RANGE_CONTROLS)[number];

// Cuántas direcciones admite la lista (las valida el DTO): es para probar
export const MAX_EXTERNAL_MAIL_RECIPIENTS = 20;

// Los límites del umbral del retraso (los valida el DTO)
export const MIN_DELAY_THRESHOLD_MIN = 1;
export const MAX_DELAY_THRESHOLD_MIN = 30;

// Los límites de las plazas por solicitud (los valida el DTO): como mucho,
// las que admite pedir una solicitud (con acompañantes)
export const MIN_SEATS_PER_REQUEST = 1;
export const MAX_SEATS_PER_REQUEST = 4;

// Los escenarios que puede simular la simulación diaria (S0 es su base)
export const DAILY_SIMULATION_SCENARIOS = ['S1', 'S2', 'S3', 'S4', 'S5'];

// El margen horario de la simulación diaria (lo valida el DTO); 0: el del
// escenario
export const MAX_DAILY_TIME_WINDOW_MIN = 120;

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
  externalMailDelivery: 'external_mail_delivery',
  externalMailRecipients: 'external_mail_recipients',
  dailySimulation: 'daily_simulation',
  dailySimulationScenario: 'daily_simulation_scenario',
  dailySimulationTimeWindowMin: 'daily_simulation_time_window_min',
  searchRangeControl: 'search_range_control',
};

// El valor si la fila falta o no es del tipo esperado: el más prudente
const DEFAULTS: PlatformSettings = {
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
    private readonly config: ConfigService,
  ) {}

  // Si el .env tiene el servidor SMTP real (EXTERNAL_SMTP_*): el panel solo
  // deja encender los correos reales si lo hay
  isExternalMailAvailable(): boolean {
    return this.config.getOrThrow<MailConfig>('mail').external !== null;
  }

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
    await this.settingsRepository.manager.transaction((manager) =>
      this.updateWithin(manager, { adminId, change }),
    );
    return this.getState();
  }

  // Lo mismo dentro de una transacción de quien llama (p. ej. aceptar una
  // sugerencia del gemelo y registrar su evento a la vez)
  async updateWithin(
    manager: EntityManager,
    { adminId, change }: { adminId: string; change: Partial<PlatformSettings> },
  ): Promise<void> {
    if (change.externalMailDelivery && !this.isExternalMailAvailable()) {
      throw new ExternalMailNotConfiguredError();
    }
    const normalized: Partial<PlatformSettings> = {
      ...change,
      ...(change.externalMailRecipients && {
        externalMailRecipients: normalizeRecipients(
          change.externalMailRecipients,
        ),
      }),
    };
    const names = SETTING_NAMES.filter(
      (name) => normalized[name] !== undefined,
    );
    await names.reduce<Promise<void>>(
      (chain, name) =>
        chain.then(() =>
          this.updateOne(manager, {
            adminId,
            name,
            value: normalized[name] as SettingValue,
          }),
        ),
      Promise.resolve(),
    );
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
    if (isSameValue(previous, value)) {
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

// En minúsculas, sin espacios y sin repetir, en el orden en que llegan
function normalizeRecipients(recipients: string[]): string[] {
  return [
    ...new Set(recipients.map((address) => address.trim().toLowerCase())),
  ];
}

// Las listas se comparan por su contenido (=== solo diría si son la misma)
function isSameValue(previous: SettingValue, value: SettingValue): boolean {
  return JSON.stringify(previous) === JSON.stringify(value);
}

function valueOf(name: SettingName, row: PlatformSetting): SettingValue {
  if (Array.isArray(DEFAULTS[name])) {
    return isStringList(row.value) ? row.value : DEFAULTS[name];
  }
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

function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}
