import { MigrationInterface, QueryRunner } from 'typeorm';

// «¿Qué ven los pasajeros de mí?» decía que quien busca ve «el trayecto»: desde
// el #561 ve la población (no la calle), y desde el #564 los pasajeros con
// plaza ven solo su trayecto, nunca de dónde sale o adónde llega el conductor.
// Solo si sigue como lo dejó UpdatePrivacyFaqAndRatingsIcon: si se cambió
// desde el panel, se deja
const OLD_ANSWER_ES =
  'Quien busca ve tu nombre, el trayecto, la hora y las plazas libres. Los pasajeros con plaza ven ' +
  'además tu nombre completo, tu correo, tu foto y tu «Sobre mí»; tu teléfono, solo si lo compartes ' +
  'y con el viaje en curso.';
const OLD_ANSWER_EN =
  'Anyone searching sees your name, the route, the time and the free seats. Passengers with a seat ' +
  'also see your full name, your email, your picture and your “About me”; your phone number only if ' +
  'you share it, while the trip is in progress.';
const NEW_ANSWER_ES =
  'Quien busca ve tu nombre, la población de salida y de llegada (no tu calle), la hora y las plazas ' +
  'libres. Los pasajeros con plaza ven además tu nombre completo, tu correo, tu foto y tu «Sobre mí»; ' +
  'tu teléfono, solo si lo compartes y con el viaje en curso. Del viaje, cada uno ve solo su trayecto ' +
  '(de su recogida al campus, o del campus a donde se baja), nunca de dónde sales o adónde llegas.';
const NEW_ANSWER_EN =
  'Anyone searching sees your name, the town you set off from and arrive at (not your street), the ' +
  'time and the free seats. Passengers with a seat also see your full name, your email, your picture ' +
  'and your “About me”; your phone number only if you share it, while the trip is in progress. Of the ' +
  'trip, each of them sees only their own leg (from their pickup to campus, or from campus to where ' +
  'they get off), never where you set off from or arrive.';

export class UpdateTripPlacesFaq1804300000000 implements MigrationInterface {
  name = 'UpdateTripPlacesFaq1804300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.replaceAnswer(queryRunner, OLD_ANSWER_ES, NEW_ANSWER_ES, 'es');
    await this.replaceAnswer(queryRunner, OLD_ANSWER_EN, NEW_ANSWER_EN, 'en');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.replaceAnswer(queryRunner, NEW_ANSWER_ES, OLD_ANSWER_ES, 'es');
    await this.replaceAnswer(queryRunner, NEW_ANSWER_EN, OLD_ANSWER_EN, 'en');
  }

  private async replaceAnswer(
    queryRunner: QueryRunner,
    from: string,
    to: string,
    language: 'es' | 'en',
  ): Promise<void> {
    const column = language === 'es' ? 'answer_es' : 'answer_en';
    await queryRunner.query(
      `UPDATE faqs SET ${column} = $1 WHERE ${column} = $2`,
      [to, from],
    );
  }
}
