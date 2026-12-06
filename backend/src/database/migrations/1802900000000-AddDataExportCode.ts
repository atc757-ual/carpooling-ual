import { MigrationInterface, QueryRunner } from 'typeorm';

// Descargar mis datos (RGPD, arts. 15 y 20): nuevo propósito data_export en
// email_codes, con las mismas reglas que los demás (6 cifras, 15 min, 3
// intentos y 60 s entre envíos)
export class AddDataExportCode1802900000000 implements MigrationInterface {
  name = 'AddDataExportCode1802900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE email_code_purpose ADD VALUE IF NOT EXISTS 'data_export'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM email_codes WHERE purpose = 'data_export'`,
    );
    await queryRunner.query(`
      ALTER TYPE email_code_purpose RENAME TO email_code_purpose_old;
      CREATE TYPE email_code_purpose AS ENUM (
        'email_verification',
        'password_reset',
        'phone_verification',
        'account_deletion'
      );
      ALTER TABLE email_codes
        ALTER COLUMN purpose TYPE email_code_purpose
        USING purpose::text::email_code_purpose;
      DROP TYPE email_code_purpose_old;
    `);
  }
}
