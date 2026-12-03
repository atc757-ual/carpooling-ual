import { MigrationInterface, QueryRunner } from 'typeorm';

// El aviso de un documento legal actualizado dice qué versión es («1.4»):
// sin ella, dos avisos seguidos de la política se veían iguales (prueba con
// NVDA, 03/12/2026). Se guarda en el propio aviso (la versión publicada de un
// documento no cambia), así los avisos no consultan la tabla de otro módulo.
// Los avisos que ya hay la toman de su documento, y la regla CHECK la ata a
// legal_document_id: los dos o ninguno
export class AddLegalDocumentVersionToNotifications1803400000000 implements MigrationInterface {
  name = 'AddLegalDocumentVersionToNotifications1803400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE notifications ADD COLUMN legal_document_version varchar(20) NULL;
      UPDATE notifications n
         SET legal_document_version = d.version
        FROM legal_documents d
       WHERE n.legal_document_id = d.id;
      ALTER TABLE notifications ADD CONSTRAINT notifications_legal_version_check
        CHECK ((legal_document_id IS NULL) = (legal_document_version IS NULL));
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE notifications
        DROP CONSTRAINT notifications_legal_version_check,
        DROP COLUMN legal_document_version;
    `);
  }
}
