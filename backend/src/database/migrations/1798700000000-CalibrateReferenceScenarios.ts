import { MigrationInterface, QueryRunner } from 'typeorm';

// Escenarios S0-S5 con los datos de la UAL (DP-06, decidido por el autor el
// 06/12/2026):
// - población: los 11 967 dispositivos del wifi de un día lectivo por el
//   factor 15 825 / 11 967 (matriculados en 2025-26) = 15 825 estudiantes;
//   S2 («mayor demanda»), × 1,5
// - reparto modal de los alumnos: encuesta del Observatorio de Movilidad de la
//   UAL (2010): vehículo privado 36,35 %, transporte público 59,43 %, bici y a
//   pie 4,22 %
// Lo demás de cada escenario no cambia
const MODAL_SPLIT =
  '{"own_car": 0.3635, "public_transport": 0.5943, "other": 0.0422}';
const USERS = 15825;
const S2_USERS = 23738;

const OLD_MODAL_SPLIT =
  '{"own_car": 0.30, "public_transport": 0.50, "other": 0.20}';
const OLD_USERS = 200;
const OLD_S2_USERS = 1000;

const CODES = ['S0', 'S1', 'S3', 'S4', 'S5'];

export class CalibrateReferenceScenarios1798700000000 implements MigrationInterface {
  name = 'CalibrateReferenceScenarios1798700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await updateScenarios(queryRunner, {
      modalSplit: MODAL_SPLIT,
      users: USERS,
      s2Users: S2_USERS,
    });
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await updateScenarios(queryRunner, {
      modalSplit: OLD_MODAL_SPLIT,
      users: OLD_USERS,
      s2Users: OLD_S2_USERS,
    });
  }
}

async function updateScenarios(
  queryRunner: QueryRunner,
  values: { modalSplit: string; users: number; s2Users: number },
): Promise<void> {
  await queryRunner.query(
    `UPDATE scenarios SET user_count = $1, modal_split = $2 WHERE code = ANY($3)`,
    [values.users, values.modalSplit, CODES],
  );
  await queryRunner.query(
    `UPDATE scenarios SET user_count = $1, modal_split = $2 WHERE code = 'S2'`,
    [values.s2Users, values.modalSplit],
  );
}
