import { MigrationInterface, QueryRunner } from 'typeorm';

// La vuelta depende de cómo se fue (return-leg.ts): cada réplica guarda los
// pasajeros que llegaron de pasajero y se quedan sin vuelta. NULL en las
// réplicas de antes: no lo medían
export class AddStrandedReturnToResults1805100000000 implements MigrationInterface {
  name = 'AddStrandedReturnToResults1805100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE simulation_results ADD COLUMN stranded_return_count integer',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE simulation_results DROP COLUMN stranded_return_count',
    );
  }
}
