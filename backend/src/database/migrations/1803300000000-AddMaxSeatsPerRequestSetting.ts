import { MigrationInterface, QueryRunner } from 'typeorm';

// Cuántas plazas puede pedir un pasajero en una solicitud: un ajuste del
// panel que empieza en 1 (decidido con el autor el 03/12/2026: cada miembro
// de la universidad pide su plaza con su cuenta, como en la Universidad de
// Málaga; y la simulación ya da 1 plaza a cada pasajero). Antes, hasta 4
export class AddMaxSeatsPerRequestSetting1803300000000 implements MigrationInterface {
  name = 'AddMaxSeatsPerRequestSetting1803300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO platform_settings (key, value)
        VALUES ('max_seats_per_request', '1')
        ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM platform_settings WHERE key = 'max_seats_per_request'`,
    );
  }
}
