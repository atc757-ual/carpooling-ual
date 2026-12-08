import { MigrationInterface, QueryRunner } from 'typeorm';

// Las únicas direcciones que reciben por el servidor SMTP real de las
// pruebas: un ajuste del panel que empieza vacío (decidido con el autor el
// 08/12/2026: se añaden y se quitan desde Ajustes, sin reiniciar el servidor)
export class AddExternalMailRecipientsSetting1803900000000 implements MigrationInterface {
  name = 'AddExternalMailRecipientsSetting1803900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO platform_settings (key, value)
        VALUES ('external_mail_recipients', '[]')
        ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM platform_settings WHERE key = 'external_mail_recipients'`,
    );
  }
}
