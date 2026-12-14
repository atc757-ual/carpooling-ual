import { MigrationInterface, QueryRunner } from 'typeorm';

// Activar el doble factor: nuevo propósito totp_setup en email_codes, con las
// mismas reglas que los demás (6 cifras, 15 min, 3 intentos y 60 s entre
// envíos)
export class AddTotpSetupCode1805000000000 implements MigrationInterface {
  name = 'AddTotpSetupCode1805000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE email_code_purpose ADD VALUE IF NOT EXISTS 'totp_setup'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM email_codes WHERE purpose = 'totp_setup'`,
    );
    await queryRunner.query(`
      ALTER TYPE email_code_purpose RENAME TO email_code_purpose_old;
      CREATE TYPE email_code_purpose AS ENUM (
        'email_verification',
        'password_reset',
        'phone_verification',
        'account_deletion',
        'data_export'
      );
      ALTER TABLE email_codes
        ALTER COLUMN purpose TYPE email_code_purpose
        USING purpose::text::email_code_purpose;
      DROP TYPE email_code_purpose_old;
    `);
  }
}
