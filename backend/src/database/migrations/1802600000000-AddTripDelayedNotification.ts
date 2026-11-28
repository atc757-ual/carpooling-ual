import { MigrationInterface, QueryRunner } from 'typeorm';

// Aviso nuevo, trip_delayed: el gemelo estima que el conductor llegará a la
// recogida de un pasajero más tarde que el umbral (ciclo de vuelta, PR B). Al
// pasajero, con su solicitud, una sola vez por viaje
export class AddTripDelayedNotification1802600000000 implements MigrationInterface {
  name = 'AddTripDelayedNotification1802600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'trip_delayed'`,
    );
  }

  // El valor nuevo del tipo se queda (PostgreSQL no permite quitarlo)
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM notifications WHERE type::text = 'trip_delayed'`,
    );
  }
}
