import { MigrationInterface, QueryRunner } from 'typeorm';

// S6, el intervalo de la app (exploratorio): S1 tal y como esté en la base
// (población, adopción y reparto modal), con la ventana solo hacia un lado,
// como la pide la app. A la ida, llegar a la hora deseada o hasta 30 min
// antes; a la vuelta, salir a la hora deseada o hasta 30 min después. Son los
// mismos 30 min en total que el ±15 de S1, dentro de la flexibilidad de
// Correia y Viegas (2010). Si ya existe, se deja como está
export class AddAppWindowScenario1805300000000 implements MigrationInterface {
  name = 'AddAppWindowScenario1805300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO scenarios (code, name, user_count, adoption_rate, modal_split, time_window_min, parameters)
       SELECT 'S6', 'Intervalo de la app', user_count, adoption_rate, modal_split, 30,
              parameters || '{"oneSidedWindow": true}'::jsonb
         FROM scenarios
        WHERE code = 'S1'
       ON CONFLICT (code) DO NOTHING`,
    );
  }

  // Solo si no se ha usado: las ejecuciones guardadas lo referencian
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM scenarios s
        WHERE s.code = 'S6'
          AND NOT EXISTS (
            SELECT 1 FROM simulation_runs r
             WHERE r.scenario_id = s.id OR r.baseline_scenario_id = s.id)`,
    );
  }
}
