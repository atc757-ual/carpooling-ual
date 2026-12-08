import { MigrationInterface, QueryRunner } from 'typeorm';

// En la vuelta del campus, dónde se baja cada pasajero (la dirección que
// buscó), para que el conductor sepa dónde deja a cada uno y el pasajero vea
// su trayecto sin la dirección del conductor (decidido con el autor el
// 08/12/2026). Las solicitudes anteriores quedan a null
export class AddRequestDropoff1804100000000 implements MigrationInterface {
  name = 'AddRequestDropoff1804100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE requests
        ADD COLUMN dropoff_location geography(Point, 4326),
        ADD COLUMN dropoff_name varchar(160)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE requests
        DROP COLUMN dropoff_name,
        DROP COLUMN dropoff_location
    `);
  }
}
