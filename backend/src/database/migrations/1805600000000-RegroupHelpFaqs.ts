import { MigrationInterface, QueryRunner } from 'typeorm';

// La ayuda, en el orden en que se usa la app: empezar, buscar o publicar, el
// día del viaje, cancelar y privacidad (lo pidió el autor el 20/12/2026).
// - «¿Hay que pagar algo?» (sola en «Ayuda») y «¿Con quién voy a viajar?»
//   (sola en «Seguridad», solo para pasajeros) pasan a «Empezar», la segunda
//   para los dos. «Ayuda» y «Seguridad» se quedan sin preguntas y la app ya
//   no las enseña; los temas siguen en el panel.
// - El margen ya no es «± 15 min»: es un rango hacia un lado (30, 45 o 60 min)
//   y, sin viajes en él, Buscar enseña los del mismo día.
// - Nueva: qué hacer si quien conduce se retrasa (#649, #650).
// Los cambios de texto, solo si siguen como estaban: lo editado desde el
// panel se deja
const TEXT_CHANGES = [
  {
    column: 'name',
    table: 'faq_topics',
    old: { es: 'Empezar y cuenta', en: 'Getting started and account' },
    new: { es: 'Empezar', en: 'Getting started' },
  },
  {
    column: 'answer',
    table: 'faqs',
    old: {
      es: 'Cuánto antes o después de tu hora te viene bien. Con llegada a las 08:00 y ± 15 min, verás los viajes que llegan entre las 07:45 y las 08:15.',
      en: 'How much earlier or later than your time suits you. With arrival at 08:00 and ± 15 min, you will see the trips arriving between 07:45 and 08:15.',
    },
    new: {
      es: 'Cuánto antes de tu hora te viene bien llegar al campus, o cuánto después de tu hora puedes salir: 30 min, 45 min o 1 h. Con llegada a las 09:00 y 30 min, verás los viajes que llegan entre las 08:30 y las 09:00.',
      en: 'How much earlier than your time you can get to the campus, or how much later than your time you can leave: 30 min, 45 min or 1 h. With arrival at 09:00 and 30 min, you will see the trips arriving between 08:30 and 09:00.',
    },
  },
  {
    column: 'answer',
    table: 'faqs',
    old: {
      es: 'Prueba con otra hora o amplía el margen. Cada día se publican viajes nuevos: vuelve a mirar más tarde.',
      en: 'Try another time or widen the margin. New trips are published every day: check again later.',
    },
    new: {
      es: 'Te enseñamos los de ese mismo día que quedan fuera de tu horario, del más cercano al más lejano, con cuánto se salen. También puedes probar otro margen u otra hora: cada día se publican viajes nuevos.',
      en: "We show you that day's trips outside your time, closest first, with how far out each one is. You can also try another margin or another time: new trips are published every day.",
    },
  },
] as const;

const MOVES = [
  { question: '¿Hay que pagar algo?', from: 'help', order: 1 },
  { question: '¿Con quién voy a viajar?', from: 'safety', order: 2 },
] as const;
const TO_TOPIC = 'getting-started';

const DELAY_FAQ = {
  topic: 'trip-day',
  questionEs: '¿Y si quien conduce se retrasa?',
  questionEn: 'What if the driver is running late?',
  answerEs:
    'Si vemos que va a llegar tarde a tu recogida, te avisamos y en En curso eliges: esperar, pedir plaza en otro viaje que encaje (conservas la tuya hasta que te acepten en el nuevo) o dejar el viaje sin penalización, siempre antes de subir al coche.',
  answerEn:
    'If we see the driver will be late for your pick-up, we let you know and, in Live, you choose: wait, request a seat on another trip that fits (you keep yours until the new one is accepted) or leave the trip without penalty, always before getting in the car.',
};

type Texts = { es: string; en: string };

export class RegroupHelpFaqs1805600000000 implements MigrationInterface {
  name = 'RegroupHelpFaqs1805600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const change of TEXT_CHANGES) {
      await this.replaceText(
        queryRunner,
        change.table,
        change.column,
        change.old,
        change.new,
      );
    }
    for (const move of MOVES) {
      await this.moveFaq(
        queryRunner,
        move.question,
        move.from,
        TO_TOPIC,
        move.order,
      );
    }
    // Ahora es de los dos: también quien conduce viaja con gente de la UAL
    await queryRunner.query(
      `UPDATE faqs SET audience = 'both', updated_at = now()
        WHERE question_es = $1 AND audience = 'passenger'`,
      [MOVES[1].question],
    );
    await queryRunner.query(
      `INSERT INTO faqs (topic_id, sort_order, audience, quick_contexts,
                         question_es, question_en, answer_es, answer_en, status)
       SELECT t.id,
              COALESCE((SELECT max(f.sort_order) FROM faqs f WHERE f.topic_id = t.id), 0) + 1,
              'passenger', '{support}', $2::varchar, $3::varchar, $4::text, $5::text, 'published'
         FROM faq_topics t
        WHERE t.key = $1
          AND NOT EXISTS (SELECT 1 FROM faqs WHERE question_es = $2::varchar)`,
      [
        DELAY_FAQ.topic,
        DELAY_FAQ.questionEs,
        DELAY_FAQ.questionEn,
        DELAY_FAQ.answerEs,
        DELAY_FAQ.answerEn,
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM faqs WHERE question_es = $1`, [
      DELAY_FAQ.questionEs,
    ]);
    await queryRunner.query(
      `UPDATE faqs SET audience = 'passenger', updated_at = now()
        WHERE question_es = $1 AND audience = 'both'`,
      [MOVES[1].question],
    );
    for (const move of MOVES) {
      await this.moveFaq(queryRunner, move.question, TO_TOPIC, move.from, 1);
    }
    for (const change of TEXT_CHANGES) {
      await this.replaceText(
        queryRunner,
        change.table,
        change.column,
        change.new,
        change.old,
      );
    }
  }

  // Solo si sigue en el tema de origen: si se movió desde el panel, se deja
  private async moveFaq(
    queryRunner: QueryRunner,
    question: string,
    fromTopic: string,
    toTopic: string,
    order: number,
  ): Promise<void> {
    await queryRunner.query(
      `UPDATE faqs SET topic_id = (SELECT id FROM faq_topics WHERE key = $3),
                       sort_order = $4, updated_at = now()
        WHERE question_es = $1
          AND topic_id = (SELECT id FROM faq_topics WHERE key = $2)`,
      [question, fromTopic, toTopic, order],
    );
  }

  // Cada idioma por separado: si solo se cambió uno desde el panel, el otro sí
  private async replaceText(
    queryRunner: QueryRunner,
    table: 'faqs' | 'faq_topics',
    column: 'answer' | 'name',
    from: Texts,
    to: Texts,
  ): Promise<void> {
    for (const language of ['es', 'en'] as const) {
      await queryRunner.query(
        `UPDATE ${table} SET ${column}_${language} = $1, updated_at = now()
          WHERE ${column}_${language} = $2`,
        [to[language], from[language]],
      );
    }
  }
}
