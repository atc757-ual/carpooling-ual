import { DataSource } from 'typeorm';

// Los tests se ejecutan en paralelo contra la misma base de datos, y los
// ajustes de la plataforma son filas compartidas: el test que los cambia los
// toma en exclusiva con un candado de PostgreSQL (advisory lock) en su
// beforeEach y los suelta en su afterEach. Mientras lo tiene, los ajustes
// están como los deja la migración (apagados y sin cambios); al soltarlo,
// vuelven a como estaban, así los tests no borran lo que se haya cambiado en
// el panel de desarrollo (p. ej. la lista de correos reales)
const PLATFORM_SETTINGS_LOCK = 801_800;

// Cada ajuste y su valor tras la migración
const MIGRATION_VALUES: Record<string, string> = {
  multi_day_publishing: 'false',
  delay_threshold_min: '5',
  max_seats_per_request: '1',
  external_mail_delivery: 'false',
  external_mail_recipients: '[]',
  daily_simulation: 'false',
  daily_simulation_scenario: '"S1"',
  daily_simulation_time_window_min: '0',
};
const SETTING_KEYS = Object.keys(MIGRATION_VALUES);

interface SettingRow {
  key: string;
  value: unknown;
  updated_at: Date | null;
  updated_by: string | null;
}

// Toma el candado, deja los ajustes como la migración y devuelve cómo
// soltarlo (con los ajustes de antes)
export async function lockPlatformSettings(
  dataSource: DataSource,
): Promise<() => Promise<void>> {
  // El candado es de la conexión: se toma y se suelta en la misma
  const runner = dataSource.createQueryRunner();
  await runner.connect();
  await runner.query('SELECT pg_advisory_lock($1)', [PLATFORM_SETTINGS_LOCK]);
  const saved = (await runner.query(
    `SELECT key, value, updated_at, updated_by FROM platform_settings
     WHERE key = ANY($1)`,
    [SETTING_KEYS],
  )) as SettingRow[];
  await Promise.all(
    SETTING_KEYS.map((key) =>
      runner.query(
        `UPDATE platform_settings
           SET value = $2::jsonb, updated_at = NULL, updated_by = NULL
         WHERE key = $1`,
        [key, MIGRATION_VALUES[key]],
      ),
    ),
  );
  return async () => {
    try {
      await Promise.all(
        saved.map((row) =>
          runner.query(
            `UPDATE platform_settings
               SET value = $2::jsonb, updated_at = $3, updated_by = $4
             WHERE key = $1`,
            [
              row.key,
              JSON.stringify(row.value),
              row.updated_at,
              row.updated_by,
            ],
          ),
        ),
      );
      await runner.query('SELECT pg_advisory_unlock($1)', [
        PLATFORM_SETTINGS_LOCK,
      ]);
    } finally {
      await runner.release();
    }
  };
}

// Enciende o apaga publicar varios días (con el candado tomado)
export async function setMultiDayPublishing(
  dataSource: DataSource,
  isOn: boolean,
): Promise<void> {
  await dataSource.query(
    `UPDATE platform_settings SET value = $1::jsonb
     WHERE key = 'multi_day_publishing'`,
    [JSON.stringify(isOn)],
  );
}

// Cambia las plazas máximas por solicitud (con el candado tomado)
export async function setMaxSeatsPerRequest(
  dataSource: DataSource,
  maxSeats: number,
): Promise<void> {
  await dataSource.query(
    `UPDATE platform_settings SET value = $1::jsonb
     WHERE key = 'max_seats_per_request'`,
    [JSON.stringify(maxSeats)],
  );
}
