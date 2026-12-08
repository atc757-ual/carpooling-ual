import { MigrationInterface, QueryRunner } from 'typeorm';

// Si los correos salen por el servidor SMTP real de las pruebas (p. ej.
// Gmail) o por el de siempre (Mailpit en desarrollo): un ajuste del panel que
// empieza apagado (decidido con el autor el 08/12/2026)
export class AddExternalMailDeliverySetting1803800000000 implements MigrationInterface {
  name = 'AddExternalMailDeliverySetting1803800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO platform_settings (key, value)
        VALUES ('external_mail_delivery', 'false')
        ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM platform_settings WHERE key = 'external_mail_delivery'`,
    );
  }
}
