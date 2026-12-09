import { MigrationInterface, QueryRunner } from 'typeorm';

// Simulación diaria: un día simulado por fecha (sintético, no son datos de
// uso real) y sus viajes. Los conductores y pasajeros son agentes del motor,
// sin relación con los usuarios de la plataforma. Borrar un día borra sus
// viajes
export class AddDailySimulation1804600000000 implements MigrationInterface {
  name = 'AddDailySimulation1804600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE daily_simulation_day_type AS ENUM
        ('teaching', 'exams', 'non_teaching', 'holiday', 'weekend');
      CREATE TYPE daily_simulation_day_status AS ENUM
        ('running', 'ok', 'no_weather', 'empty', 'failed');
      CREATE TYPE daily_simulation_trip_leg AS ENUM
        ('to-campus', 'from-campus');
      CREATE TYPE daily_simulation_trip_outcome AS ENUM
        ('full', 'partial', 'empty', 'cancelled');

      CREATE TABLE daily_simulation_days (
        date                date PRIMARY KEY,
        seed                bigint NOT NULL CHECK (seed >= 0),
        day_type            daily_simulation_day_type NOT NULL,
        factors             jsonb NOT NULL,
        calendar_version    varchar(100) NOT NULL,
        scenario_code       varchar(10) NOT NULL,
        settings            jsonb NOT NULL,
        weather             jsonb,
        aemet_raw           jsonb,
        status              daily_simulation_day_status NOT NULL DEFAULT 'running',
        summary             jsonb,
        unmatched_by_reason jsonb,
        delays              jsonb,
        duration_ms         integer CHECK (duration_ms >= 0),
        is_rerun            boolean NOT NULL DEFAULT false,
        created_at          timestamptz NOT NULL DEFAULT now(),
        updated_at          timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE daily_simulation_trips (
        id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        date                  date NOT NULL
                                REFERENCES daily_simulation_days(date) ON DELETE CASCADE,
        driver_agent_id       varchar(40) NOT NULL,
        passenger_agent_ids   text[] NOT NULL,
        origin_town           varchar(100) NOT NULL,
        leg                   daily_simulation_trip_leg NOT NULL,
        planned_departure_min smallint NOT NULL
                                CHECK (planned_departure_min BETWEEN 0 AND 1439),
        planned_arrival_min   smallint NOT NULL
                                CHECK (planned_arrival_min BETWEEN 0 AND 1439),
        delay_min             smallint NOT NULL DEFAULT 0 CHECK (delay_min >= 0),
        detour_min            smallint NOT NULL DEFAULT 0 CHECK (detour_min >= 0),
        offered_seats         smallint NOT NULL CHECK (offered_seats > 0),
        occupied_seats        smallint NOT NULL
                                CHECK (occupied_seats BETWEEN 0 AND offered_seats),
        outcome               daily_simulation_trip_outcome NOT NULL
      );

      CREATE INDEX idx_daily_simulation_trips_date
        ON daily_simulation_trips (date, id);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE daily_simulation_trips;
      DROP TABLE daily_simulation_days;
      DROP TYPE daily_simulation_trip_outcome;
      DROP TYPE daily_simulation_trip_leg;
      DROP TYPE daily_simulation_day_status;
      DROP TYPE daily_simulation_day_type;
    `);
  }
}
