import { MigrationInterface, QueryRunner } from 'typeorm';

// Margen horario de la simulación diaria (0: el del escenario). Lo puede
// cambiar una sugerencia del gemelo aceptada sin tocar los escenarios S0–S5
export class AddDailyTimeWindowSetting1804620000000 implements MigrationInterface {
  name = 'AddDailyTimeWindowSetting1804620000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO platform_settings (key, value)
        VALUES ('daily_simulation_time_window_min', '0')
        ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM platform_settings WHERE key = 'daily_simulation_time_window_min'`,
    );
  }
}
