import { MigrationInterface, QueryRunner } from 'typeorm';

// Textos legales definitivos (decidido con el autor el 20/12/2026, tras la
// revisión visual): quita el «Texto provisional, pendiente de revisión» del
// principio y llama a la app siempre «Carpooling UAL» (no «UAL Carpool»).
// - Condiciones: borrador 1.1 (cambio menor).
// - Política de privacidad: se aplica al borrador 1.6, que ya existe.
// - Declaraciones del conductor y del vehículo: borradores 1.2 y 1.1.
// Todos en español y en inglés; los publica la migración siguiente. Cada
// borrador nuevo copia la versión vigente y se crea solo si no hay ya uno de
// ese tipo; su versión es la siguiente menor. El de la política se cambia
// solo si conserva su resumen (si se editó desde el panel, se deja)
const PROVISIONAL_ES = String.raw`^<p>Texto provisional, pendiente de revisión\.</p>\s*`;
const PROVISIONAL_EN = String.raw`^<p>Provisional text, pending review\.</p>\s*`;
const OLD_NAME = 'UAL Carpool';
const NAME = 'Carpooling UAL';

interface NewDraft {
  type: string;
  summary: string;
  summaryEn: string;
}

const NEW_DRAFTS: readonly NewDraft[] = [
  {
    type: 'terms',
    summary:
      'Las condiciones dejan de ser provisionales y la app se llama igual en todas partes: Carpooling UAL.',
    summaryEn:
      'The terms are no longer provisional and the app has the same name everywhere: Carpooling UAL.',
  },
  {
    type: 'driver_declaration',
    summary: 'La app se llama igual en todas partes: Carpooling UAL.',
    summaryEn: 'The app has the same name everywhere: Carpooling UAL.',
  },
  {
    type: 'vehicle_declaration',
    summary: 'La app se llama igual en todas partes: Carpooling UAL.',
    summaryEn: 'The app has the same name everywhere: Carpooling UAL.',
  },
];

// El resumen del borrador 1.6 de la política, antes y después
const PRIVACY_SUMMARY =
  'Explicamos qué ve cada uno del viaje: los pasajeros, solo su trayecto; quien busca, la población. Y el enlace de «Compartir viaje» deja de funcionar al terminar el viaje.';
const PRIVACY_SUMMARY_EN =
  'We explain what each person sees of a trip: passengers, only their own leg; people searching, the town. And the «Share trip» link stops working when the trip ends.';
const FINAL_PRIVACY_SUMMARY = `${PRIVACY_SUMMARY} Además, el texto deja de ser provisional.`;
const FINAL_PRIVACY_SUMMARY_EN = `${PRIVACY_SUMMARY_EN} And the text is no longer provisional.`;

// El texto definitivo de una columna: sin el aviso de provisional y con el
// nombre de la app. $1 y $2, los avisos; $3 y $4, el nombre antiguo y el nuevo
function finalText(column: string, provisional: '$1' | '$2'): string {
  return `regexp_replace(replace(${column}, $3, $4), ${provisional}, '')`;
}

export class AddFinalLegalTextDrafts1805700000000 implements MigrationInterface {
  name = 'AddFinalLegalTextDrafts1805700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const texts = [PROVISIONAL_ES, PROVISIONAL_EN, OLD_NAME, NAME];
    for (const draft of NEW_DRAFTS) {
      await queryRunner.query(
        `INSERT INTO legal_documents
                (type, version, content, content_en, status, change_type, summary, summary_en)
         SELECT current.type,
                split_part(current.version, '.', 1) || '.' ||
                  (split_part(current.version, '.', 2)::int + 1),
                ${finalText('current.content', '$1')},
                ${finalText('current.content_en', '$2')},
                'draft', 'minor', $6, $7
           FROM (SELECT type, version, content, content_en FROM legal_documents
                  WHERE type = $5 AND status = 'published'
                  ORDER BY published_at DESC LIMIT 1) AS current
          WHERE NOT EXISTS (
            SELECT 1 FROM legal_documents WHERE type = $5 AND status = 'draft')`,
        [...texts, draft.type, draft.summary, draft.summaryEn],
      );
    }
    await queryRunner.query(
      `UPDATE legal_documents
          SET content = ${finalText('content', '$1')},
              content_en = ${finalText('content_en', '$2')},
              summary = $6, summary_en = $8
        WHERE type = 'privacy' AND status = 'draft'
          AND summary = $5 AND summary_en = $7`,
      [
        ...texts,
        PRIVACY_SUMMARY,
        FINAL_PRIVACY_SUMMARY,
        PRIVACY_SUMMARY_EN,
        FINAL_PRIVACY_SUMMARY_EN,
      ],
    );
  }

  // Quita los borradores nuevos si siguen como se crearon y devuelve el aviso
  // de provisional al de la política (el nombre de la app no lo usaba)
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const draft of NEW_DRAFTS) {
      await queryRunner.query(
        `DELETE FROM legal_documents
          WHERE type = $1 AND status = 'draft' AND summary = $2`,
        [draft.type, draft.summary],
      );
    }
    await queryRunner.query(
      `UPDATE legal_documents
          SET content = $1 || content, content_en = $2 || content_en,
              summary = $4, summary_en = $6
        WHERE type = 'privacy' AND status = 'draft'
          AND summary = $3 AND summary_en = $5`,
      [
        '<p>Texto provisional, pendiente de revisión.</p>\n\n',
        '<p>Provisional text, pending review.</p>\n\n',
        FINAL_PRIVACY_SUMMARY,
        PRIVACY_SUMMARY,
        FINAL_PRIVACY_SUMMARY_EN,
        PRIVACY_SUMMARY_EN,
      ],
    );
  }
}
