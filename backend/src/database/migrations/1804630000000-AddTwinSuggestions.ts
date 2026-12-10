import { MigrationInterface, QueryRunner } from 'typeorm';

// Sugerencias del gemelo: cambios de ajustes que proponen las reglas sobre la
// simulación diaria y que un administrador acepta o descarta. Como mucho una
// pendiente por regla (índice único parcial)
export class AddTwinSuggestions1804630000000 implements MigrationInterface {
  name = 'AddTwinSuggestions1804630000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE twin_suggestion_rule AS ENUM ('delay_threshold', 'time_window');
      CREATE TYPE twin_suggestion_status AS ENUM
        ('pending', 'accepted', 'dismissed', 'expired');

      CREATE TABLE twin_suggestions (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        rule           twin_suggestion_rule NOT NULL,
        target         varchar(20) NOT NULL CHECK (target IN ('platform', 'simulation')),
        setting_name   varchar(60) NOT NULL,
        current_value  jsonb NOT NULL,
        proposed_value jsonb NOT NULL,
        evidence       jsonb NOT NULL,
        status         twin_suggestion_status NOT NULL DEFAULT 'pending',
        decided_by     uuid REFERENCES users(id) ON DELETE SET NULL,
        decided_at     timestamptz,
        created_at     timestamptz NOT NULL DEFAULT now()
      );

      CREATE UNIQUE INDEX uq_twin_suggestions_pending_rule
        ON twin_suggestions (rule) WHERE status = 'pending';
      CREATE INDEX idx_twin_suggestions_status_created
        ON twin_suggestions (status, created_at DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE twin_suggestions;
      DROP TYPE twin_suggestion_status;
      DROP TYPE twin_suggestion_rule;
    `);
  }
}
