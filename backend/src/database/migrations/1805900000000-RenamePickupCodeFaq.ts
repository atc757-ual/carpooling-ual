import { MigrationInterface, QueryRunner } from 'typeorm';

// La app lo llama «Código de recogida» («Pick-up code»), pero la pregunta de
// Ayuda decía «código de embarque» («boarding code»): un mismo nombre en todas
// partes (revisión visual del 20/12/2026). Solo si sigue como la dejó AddFaqs:
// si se cambió desde el panel, se deja
const OLD_QUESTION_ES = '¿Para qué es el código de embarque?';
const OLD_QUESTION_EN = 'What is the boarding code for?';
const NEW_QUESTION_ES = '¿Para qué es el código de recogida?';
const NEW_QUESTION_EN = 'What is the pick-up code for?';

export class RenamePickupCodeFaq1805900000000 implements MigrationInterface {
  name = 'RenamePickupCodeFaq1805900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.replaceQuestion(
      queryRunner,
      OLD_QUESTION_ES,
      NEW_QUESTION_ES,
      'es',
    );
    await this.replaceQuestion(
      queryRunner,
      OLD_QUESTION_EN,
      NEW_QUESTION_EN,
      'en',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.replaceQuestion(
      queryRunner,
      NEW_QUESTION_ES,
      OLD_QUESTION_ES,
      'es',
    );
    await this.replaceQuestion(
      queryRunner,
      NEW_QUESTION_EN,
      OLD_QUESTION_EN,
      'en',
    );
  }

  private async replaceQuestion(
    queryRunner: QueryRunner,
    from: string,
    to: string,
    language: 'es' | 'en',
  ): Promise<void> {
    const column = language === 'es' ? 'question_es' : 'question_en';
    await queryRunner.query(
      `UPDATE faqs SET ${column} = $1 WHERE ${column} = $2`,
      [to, from],
    );
  }
}
