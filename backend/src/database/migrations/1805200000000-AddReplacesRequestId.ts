import { MigrationInterface, QueryRunner } from 'typeorm';

// Pedir otro viaje sin soltar la plaza del que llega tarde: la solicitud
// nueva apunta a la plaza que sustituye, que se cancela al aceptarse la nueva.
// Índice parcial: al subir al coche retrasado se buscan sus sustituciones
// pendientes
export class AddReplacesRequestId1805200000000 implements MigrationInterface {
  name = 'AddReplacesRequestId1805200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE requests
        ADD COLUMN replaces_request_id uuid NULL
        REFERENCES requests(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      CREATE INDEX idx_requests_replaces_pending
        ON requests (replaces_request_id)
        WHERE replaces_request_id IS NOT NULL AND status = 'pending'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX idx_requests_replaces_pending`);
    await queryRunner.query(
      `ALTER TABLE requests DROP COLUMN replaces_request_id`,
    );
  }
}
