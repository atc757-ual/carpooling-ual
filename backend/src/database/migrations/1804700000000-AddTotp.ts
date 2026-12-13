import { MigrationInterface, QueryRunner } from 'typeorm';

// Doble factor (TOTP) de los administradores: el secreto cifrado de cada cuenta
// y sus códigos de recuperación, con HMAC
export class AddTotp1804700000000 implements MigrationInterface {
  name = 'AddTotp1804700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE user_totp (
        user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
        secret_encrypted text NOT NULL,
        enabled_at timestamptz,
        last_used_step integer,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE totp_recovery_codes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES user_totp (user_id) ON DELETE CASCADE,
        code_hash char(64) NOT NULL,
        used_at timestamptz,
        UNIQUE (user_id, code_hash)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE totp_recovery_codes');
    await queryRunner.query('DROP TABLE user_totp');
  }
}
