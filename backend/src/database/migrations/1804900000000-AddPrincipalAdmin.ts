import { MigrationInterface, QueryRunner } from 'typeorm';

// Administrador principal (RF-25): el único que gestiona a los demás
// administradores. El índice impide que haya dos y la restricción, que deje de
// ser administrador sin traspasarlo antes.
// En las bases que ya existen lo recibe el administrador activo al que nadie
// le dio el perfil desde el panel (lo dice el registro de acciones); si hay
// varios, el de la cuenta más antigua. Sin administradores no se marca a
// nadie: lo será el primero (npm run create-admin)
export class AddPrincipalAdmin1804900000000 implements MigrationInterface {
  name = 'AddPrincipalAdmin1804900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE admin_profiles
        ADD COLUMN is_principal boolean NOT NULL DEFAULT false,
        ADD CONSTRAINT admin_profiles_principal_active_check
          CHECK (is_active OR NOT is_principal);

      CREATE UNIQUE INDEX uq_admin_profiles_principal
        ON admin_profiles (is_principal) WHERE is_principal;

      UPDATE admin_profiles SET is_principal = true
       WHERE user_id = (
         SELECT a.user_id
           FROM admin_profiles a
           JOIN users u ON u.id = a.user_id
          WHERE a.is_active
            AND u.deactivated_at IS NULL
            AND u.disabled_at IS NULL
          ORDER BY EXISTS (
                     SELECT 1 FROM admin_actions x
                      WHERE x.target_user_id = a.user_id
                        AND x.action = 'profile.activated'
                        AND x.details->>'profile' = 'admin'
                   ),
                   u.created_at,
                   a.enrolled_at,
                   a.user_id
          LIMIT 1
       );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX uq_admin_profiles_principal;
      ALTER TABLE admin_profiles
        DROP CONSTRAINT admin_profiles_principal_active_check,
        DROP COLUMN is_principal;
    `);
  }
}
