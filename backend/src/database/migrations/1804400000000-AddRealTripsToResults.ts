import { MigrationInterface, QueryRunner } from 'typeorm';

// Paso 2b del gemelo digital: cada réplica guarda lo que aportan los viajes
// reales de la copia del gemelo vivo (los que se ofrecen, los que llevan a
// alguien y los tramos de pasajero que cubren). NULL en las réplicas de antes:
// no lo medían
export class AddRealTripsToResults1804400000000 implements MigrationInterface {
  name = 'AddRealTripsToResults1804400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE simulation_results ADD COLUMN real_trips jsonb',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE simulation_results DROP COLUMN real_trips',
    );
  }
}
