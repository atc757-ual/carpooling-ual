import { MigrationInterface, QueryRunner } from 'typeorm';

// La población de cada extremo del viaje («La Cañada de San Urbano
// (Almería)»), para enseñarla en vez de la calle a quien no tiene plaza
// (decidido con el autor el 08/12/2026). Los viajes ya publicados no la
// tienen: quedan a null y la app enseña solo «Zona aproximada»
export class AddTripLocalities1804000000000 implements MigrationInterface {
  name = 'AddTripLocalities1804000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE trips
        ADD COLUMN origin_locality varchar(160),
        ADD COLUMN destination_locality varchar(160)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE trips
        DROP COLUMN destination_locality,
        DROP COLUMN origin_locality
    `);
  }
}
