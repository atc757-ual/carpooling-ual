import { MigrationInterface, QueryRunner } from 'typeorm';

// El umbral del retraso (PR B) pasa a ser un ajuste del panel: minutos de
// espera a partir de los que se avisa al pasajero. Empieza en 5, la cifra
// provisional que había fija en el código, hasta que la fije el director
export class AddDelayThresholdSetting1802700000000 implements MigrationInterface {
  name = 'AddDelayThresholdSetting1802700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO platform_settings (key, value)
        VALUES ('delay_threshold_min', '5')
        ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM platform_settings WHERE key = 'delay_threshold_min'`,
    );
  }
}
