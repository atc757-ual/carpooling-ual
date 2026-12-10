import { MigrationInterface, QueryRunner } from 'typeorm';

// Ajustes de la simulación diaria: apagada por defecto (sintética: se apaga
// antes de las pruebas con usuarios reales) y el escenario que se simula
// cada día, S1 con su S0 emparejado
export class AddDailySimulationSettings1804610000000 implements MigrationInterface {
  name = 'AddDailySimulationSettings1804610000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO platform_settings (key, value)
        VALUES ('daily_simulation', 'false'),
               ('daily_simulation_scenario', '"S1"')
        ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM platform_settings
        WHERE key IN ('daily_simulation', 'daily_simulation_scenario')
    `);
  }
}
