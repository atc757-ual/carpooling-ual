import { MigrationInterface, QueryRunner } from 'typeorm';

// La tolerancia horaria (± 5, 10, 15 o 20 min) era el margen por defecto de
// Buscar. Desde el rango de horas, el margen se elige en cada búsqueda (30 min
// por defecto) y la preferencia ya no se usaba
export class DropTimeTolerance1805400000000 implements MigrationInterface {
  name = 'DropTimeTolerance1805400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE users DROP COLUMN time_tolerance_min`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE users
        ADD COLUMN time_tolerance_min smallint NOT NULL DEFAULT 15
        CHECK (time_tolerance_min BETWEEN 0 AND 120)
    `);
  }
}
