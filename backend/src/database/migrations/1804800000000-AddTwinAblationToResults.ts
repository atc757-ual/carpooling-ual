import { MigrationInterface, QueryRunner } from 'typeorm';

// HE2 (exploratoria): cada réplica de S5 guarda la recuperación ante retrasos
// con y sin gemelo (afectados, recolocados, sin plaza y espera en la
// recogida). NULL en los demás escenarios y en las réplicas de antes: no lo
// medían
export class AddTwinAblationToResults1804800000000 implements MigrationInterface {
  name = 'AddTwinAblationToResults1804800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE simulation_results ADD COLUMN twin_ablation jsonb',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE simulation_results DROP COLUMN twin_ablation',
    );
  }
}
