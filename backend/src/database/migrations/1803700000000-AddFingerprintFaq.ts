import { MigrationInterface, QueryRunner } from 'typeorm';

// Pregunta frecuente sobre la entrada con huella (06/12/2026, con la Política
// de privacidad 1.5): qué hace la app con la huella. Publicada, en el tema
// «Privacidad», para conductores y pasajeros, al final de sus preguntas. Solo
// si aún no existe (si se creó desde el panel, no se duplica)
const QUESTION_ES = '¿Qué hace la app con mi huella?';
const QUESTION_EN = 'What does the app do with my fingerprint?';
const ANSWER_ES =
  'Nada: la comprueba tu móvil y la app nunca la recibe. Si activas «Entrar con huella» (solo en la ' +
  'app Android), tu correo y tu contraseña se guardan cifrados en el dispositivo y solo se usan ' +
  'cuando el móvil reconoce tu huella. Puedes desactivarlo cuando quieras en Mi perfil, y se borran.';
const ANSWER_EN =
  'Nothing: your phone checks it and the app never receives it. If you turn on “Fingerprint sign-in” ' +
  '(Android app only), your email and password are stored encrypted on the device and are only used ' +
  'when your phone recognises your fingerprint. You can turn it off any time in My profile, and they ' +
  'are removed.';

export class AddFingerprintFaq1803700000000 implements MigrationInterface {
  name = 'AddFingerprintFaq1803700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO faqs (
         topic_id, sort_order, audience, question_es, question_en,
         answer_es, answer_en, status
       )
       SELECT topic.id,
              COALESCE((SELECT MAX(sort_order) FROM faqs WHERE topic_id = topic.id), 0) + 1,
              'both', $1::varchar, $2::varchar, $3::text, $4::text, 'published'
         FROM faq_topics AS topic
        WHERE topic.key = 'privacy'
          AND NOT EXISTS (SELECT 1 FROM faqs WHERE question_es = $1::varchar)`,
      [QUESTION_ES, QUESTION_EN, ANSWER_ES, ANSWER_EN],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM faqs WHERE question_es = $1 AND answer_es = $2`,
      [QUESTION_ES, ANSWER_ES],
    );
  }
}
