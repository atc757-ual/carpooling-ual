import { MigrationInterface, QueryRunner } from 'typeorm';

// Publica los textos legales definitivos (decidido con el autor el
// 20/12/2026): las Condiciones 1.1, la Política de privacidad 1.6 y las
// declaraciones del conductor 1.2 y del vehículo 1.1, todas cambios menores,
// igual que «Publicar» en el panel (LegalDocumentsService.publish): cada una
// pasa a ser la vigente y se registra legal_document.published (versión 2 del
// contrato, sin admin: las publica una migración). Las condiciones y la
// política se avisan en Avisos a cada usuario activo, con su versión; las
// declaraciones no (se piden en su flujo y, al ser un cambio menor, no hay que
// volver a aceptarlas). Van juntas porque son una sola decisión: quitar el
// «Texto provisional» y usar un solo nombre para la app. Cada borrador se
// publica solo si es la versión esperada, tiene resumen y su inglés (como
// exige el panel) y, salvo la política, conserva el resumen con que lo creó
// la migración anterior; si no, se deja
interface Publication {
  type: string;
  version: string;
  // null: basta con la versión (la política 1.6 ya era un borrador revisado)
  summary: string | null;
  notification: 'terms_updated' | 'privacy_updated' | null;
}

const PUBLICATIONS: readonly Publication[] = [
  {
    type: 'terms',
    version: '1.1',
    summary:
      'Las condiciones dejan de ser provisionales y la app se llama igual en todas partes: Carpooling UAL.',
    notification: 'terms_updated',
  },
  {
    type: 'privacy',
    version: '1.6',
    summary: null,
    notification: 'privacy_updated',
  },
  {
    type: 'driver_declaration',
    version: '1.2',
    summary: 'La app se llama igual en todas partes: Carpooling UAL.',
    notification: null,
  },
  {
    type: 'vehicle_declaration',
    version: '1.1',
    summary: 'La app se llama igual en todas partes: Carpooling UAL.',
    notification: null,
  },
];

interface PublishedRow {
  id: string;
  version: string;
  change_type: string;
  summary: string;
  published_at: Date;
}

async function publish(
  queryRunner: QueryRunner,
  publication: Publication,
): Promise<void> {
  // Con WITH, la consulta devuelve solo las filas (un UPDATE suelto, en
  // TypeORM, devuelve [filas, número]). clock_timestamp() y no now(): en una
  // base de datos nueva todas las migraciones van en una transacción y now()
  // daría la misma fecha a versiones seguidas (la vigente es la más reciente)
  const rows = (await queryRunner.query(
    `WITH published AS (
       UPDATE legal_documents
          SET status = 'published', published_at = clock_timestamp()
        WHERE type = $1 AND status = 'draft' AND version = $2
          AND summary IS NOT NULL AND ($3::text IS NULL OR summary = $3)
          AND content_en IS NOT NULL AND summary_en IS NOT NULL
        RETURNING id, version, change_type, summary, published_at)
     SELECT * FROM published`,
    [publication.type, publication.version, publication.summary],
  )) as PublishedRow[];
  const published = rows[0];
  if (published === undefined) {
    return;
  }
  await queryRunner.query(
    `INSERT INTO events (id, type, version, source_entity_id, payload)
     VALUES (gen_random_uuid(), 'legal_document.published', 2, $1, $2)`,
    [
      published.id,
      JSON.stringify({
        type: publication.type,
        version: published.version,
        changeType: published.change_type,
        summary: published.summary,
        publishedAt: new Date(published.published_at).toISOString(),
        adminId: null,
      }),
    ],
  );
  if (publication.notification !== null) {
    await queryRunner.query(
      `INSERT INTO notifications
              (user_id, type, legal_document_id, legal_document_version)
       SELECT id, $1::notification_type, $2, $3 FROM users WHERE deactivated_at IS NULL`,
      [publication.notification, published.id, published.version],
    );
  }
}

// Vuelve a dejarla en borrador: el disparador impide cambiar una versión
// publicada, así que se desactiva solo durante este cambio. Se quitan sus
// avisos y su evento (nadie la ha aceptado: es un cambio menor)
async function unpublish(
  queryRunner: QueryRunner,
  publication: Publication,
): Promise<void> {
  const rows = (await queryRunner.query(
    `SELECT id FROM legal_documents
      WHERE type = $1 AND status = 'published' AND version = $2`,
    [publication.type, publication.version],
  )) as { id: string }[];
  const document = rows[0];
  if (document === undefined) {
    return;
  }
  await queryRunner.query(
    'DELETE FROM notifications WHERE legal_document_id = $1',
    [document.id],
  );
  await queryRunner.query(
    `DELETE FROM events
      WHERE source_entity_id = $1 AND type = 'legal_document.published'`,
    [document.id],
  );
  await queryRunner.query(
    'ALTER TABLE legal_documents DISABLE TRIGGER legal_documents_protect_published',
  );
  await queryRunner.query(
    `UPDATE legal_documents
        SET status = 'draft', published_at = NULL, published_by = NULL
      WHERE id = $1`,
    [document.id],
  );
  await queryRunner.query(
    'ALTER TABLE legal_documents ENABLE TRIGGER legal_documents_protect_published',
  );
}

export class PublishFinalLegalTexts1805800000000 implements MigrationInterface {
  name = 'PublishFinalLegalTexts1805800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const publication of PUBLICATIONS) {
      await publish(queryRunner, publication);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const publication of [...PUBLICATIONS].reverse()) {
      await unpublish(queryRunner, publication);
    }
  }
}
