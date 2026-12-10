import { MigrationInterface, QueryRunner } from 'typeorm';

// El enlace de «Compartir viaje» se apaga al terminar el viaje (decidido con el
// autor el 09/12/2026): ya no hay «Dejar de compartir» ni las 24 h de después.
// Lo añade al borrador de la Política de privacidad 1.6 (una versión publicada
// no se cambia). Cada frase se cambia solo si sigue como estaba: si se editó
// desde el panel, se deja
const SUMMARY_16 =
  'Explicamos qué ve cada uno del viaje: los pasajeros, solo su trayecto; quien busca, la población.';
const SUMMARY_16_EN =
  'We explain what each person sees of a trip: passengers, only their own leg; people searching, the town.';

const SUMMARY =
  'Explicamos qué ve cada uno del viaje: los pasajeros, solo su trayecto; quien busca, la población. Y el enlace de «Compartir viaje» deja de funcionar al terminar el viaje.';
const SUMMARY_EN =
  'We explain what each person sees of a trip: passengers, only their own leg; people searching, the town. And the «Share trip» link stops working when the trip ends.';

// [texto del borrador, texto nuevo]
const REPLACEMENTS_ES: ReadonlyArray<readonly [string, string]> = [
  [
    'estado del viaje (esperando la recogida, en el coche o terminado)',
    'estado del viaje (esperando la recogida o en el coche)',
  ],
  [
    'El enlace funciona desde que se acepta la plaza. Al terminar o cancelarse el viaje deja de mostrar\n  la posición y la matrícula, y a las 24 horas deja de funcionar. Puedes dejar de compartir cuando\n  quieras y el enlace deja de funcionar al momento.',
    'El enlace funciona desde que se acepta la plaza y deja de funcionar al terminar o cancelarse el\n  viaje, o si dejas la plaza: no hace falta retirarlo. Si lo vuelves a compartir, se envía el mismo\n  enlace.',
  ],
];

const REPLACEMENTS_EN: ReadonlyArray<readonly [string, string]> = [
  [
    'status of the trip (waiting for pickup, in the car or finished)',
    'status of the trip (waiting for pickup or in the car)',
  ],
  [
    'The link works from when the seat is accepted. When the trip ends or is cancelled, it stops showing\n  the position and the licence plate, and after 24 hours it stops working. You can stop sharing\n  whenever you like and the link stops working immediately.',
    'The link works from when the seat is accepted and stops working when the trip ends or is\n  cancelled, or if you leave the seat: there is no need to withdraw it. If you share it again, the\n  same link is sent.',
  ],
];

// replace(replace(columna, $a, $b), $c, $d)… con los parámetros desde `first`
function replacedColumn(
  column: string,
  replacements: ReadonlyArray<readonly [string, string]>,
  first: number,
): string {
  return replacements.reduce(
    (sql, _pair, index) =>
      `replace(${sql}, $${first + index * 2}, $${first + index * 2 + 1})`,
    column,
  );
}

function swapped(
  replacements: ReadonlyArray<readonly [string, string]>,
): ReadonlyArray<readonly [string, string]> {
  return replacements.map(([before, after]) => [after, before] as const);
}

async function applyToDraft(
  queryRunner: QueryRunner,
  es: ReadonlyArray<readonly [string, string]>,
  en: ReadonlyArray<readonly [string, string]>,
  summaries: readonly [string, string, string, string],
): Promise<void> {
  const content = replacedColumn('content', es, 5);
  const contentEn = replacedColumn('content_en', en, 5 + es.length * 2);
  await queryRunner.query(
    `UPDATE legal_documents
        SET content = ${content},
            content_en = ${contentEn},
            summary = CASE WHEN summary = $1 THEN $2 ELSE summary END,
            summary_en = CASE WHEN summary_en = $3 THEN $4 ELSE summary_en END
      WHERE type = 'privacy' AND status = 'draft'`,
    [...summaries, ...es.flat(), ...en.flat()],
  );
}

export class EndTripShareInPrivacyDraft1804500000000 implements MigrationInterface {
  name = 'EndTripShareInPrivacyDraft1804500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await applyToDraft(queryRunner, REPLACEMENTS_ES, REPLACEMENTS_EN, [
      SUMMARY_16,
      SUMMARY,
      SUMMARY_16_EN,
      SUMMARY_EN,
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await applyToDraft(
      queryRunner,
      swapped(REPLACEMENTS_ES),
      swapped(REPLACEMENTS_EN),
      [SUMMARY, SUMMARY_16, SUMMARY_EN, SUMMARY_16_EN],
    );
  }
}
