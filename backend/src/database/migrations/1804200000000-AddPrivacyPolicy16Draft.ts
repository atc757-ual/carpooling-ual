import { MigrationInterface, QueryRunner } from 'typeorm';

// Borrador de la Política de privacidad 1.6 (cambio menor), del 08/12/2026:
// qué ve cada uno del viaje desde los PR #561 a #565. El conductor y la
// administración ven los extremos exactos; cada pasajero con plaza, solo su
// trayecto (su recogida y el campus al ir; el campus y dónde se baja al
// volver) y el recorrido entre esos dos puntos; quien busca, la población y un
// punto aproximado. Se guarda también dónde se baja cada pasajero en la vuelta.
// Se publica cuando lo revise el director, desde el panel o con su migración.
// Se crea solo si no hay ya un borrador; su versión es la siguiente menor a la
// vigente. Cada frase se cambia solo si sigue como en la 1.5: si se editó
// desde el panel, se deja
const SUMMARY =
  'Explicamos qué ve cada uno del viaje: los pasajeros, solo su trayecto; quien busca, la población.';

const SUMMARY_EN =
  'We explain what each person sees of a trip: passengers, only their own leg; people searching, the town.';

// [texto de la 1.5, texto de la 1.6]
const REPLACEMENTS_ES: ReadonlyArray<readonly [string, string]> = [
  [
    '    Viajes: origen, destino, horarios,',
    '    Viajes: origen y destino (con su población), horarios,',
  ],
  [
    '    solicitudes y puntos de recogida.',
    '    solicitudes, puntos de recogida y, en la vuelta del campus, dónde se baja cada pasajero.',
  ],
  [
    'la posición del coche y el recorrido en el\n  mapa.',
    'la posición del coche y el recorrido en el\n  mapa, solo entre tu recogida y tu destino.',
  ],
  [
    'ni a los demás pasajeros, ni sus puntos de recogida.',
    'ni a los demás pasajeros, ni sus puntos de recogida, ni de dónde sale o adónde\n  llega el conductor.',
  ],
  [
    '    El origen y el destino de un viaje los ven exactos su conductor, sus pasajeros aceptados y la\n' +
      '    administración; quien busca viaje los ve aproximados (a unos 500 m) y sin el recorrido, salvo\n' +
      '    los parkings del campus.',
    '    El origen y el destino exactos de un viaje los ven su conductor y la administración. Cada\n' +
      '    pasajero con plaza ve solo su trayecto: al ir, su recogida y el campus; al volver, el campus y\n' +
      '    dónde se baja; y el recorrido entre esos dos puntos, nunca de dónde sale o adónde llega el\n' +
      '    conductor. Su recogida y dónde se baja los ve también el conductor, pero no los demás\n' +
      '    pasajeros. Quien busca viaje ve la población y un punto aproximado (a unos 500 m), sin el\n' +
      '    recorrido; los parkings del campus se ven tal cual.',
  ],
];

const REPLACEMENTS_EN: ReadonlyArray<readonly [string, string]> = [
  [
    '    Trips: origin, destination, times,',
    '    Trips: origin and destination (with their town), times,',
  ],
  [
    '    requests and pickup points.',
    '    requests, pickup points and, on trips back from campus, where each passenger gets off.',
  ],
  [
    "the car's position and the route on the\n  map.",
    "the car's position and the route on the\n  map, only between your pickup and your destination.",
  ],
  [
    'other passengers or their pickup points.',
    'other passengers, their pickup points or where the driver sets off from or\n  arrives.',
  ],
  [
    '    The exact origin and destination of a trip are seen by its driver, its accepted passengers and the\n' +
      '    administration; people searching for a trip see them approximately (to within about 500 m) and\n' +
      '    without the route, except for the campus car parks.',
    '    The exact origin and destination of a trip are seen by its driver and the administration. Each\n' +
      '    passenger with a seat sees only their own leg: going, their pickup and the campus; coming back,\n' +
      '    the campus and where they get off; and the route between those two points, never where the\n' +
      '    driver sets off from or arrives. The driver also sees their pickup and where they get off, but\n' +
      '    other passengers do not. People searching for a trip see the town and an approximate point (to\n' +
      '    within about 500 m), without the route; the campus car parks are shown as they are.',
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

export class AddPrivacyPolicy16Draft1804200000000 implements MigrationInterface {
  name = 'AddPrivacyPolicy16Draft1804200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const content = replacedColumn('current.content', REPLACEMENTS_ES, 3);
    const contentEn = replacedColumn(
      'current.content_en',
      REPLACEMENTS_EN,
      3 + REPLACEMENTS_ES.length * 2,
    );
    await queryRunner.query(
      `INSERT INTO legal_documents
              (type, version, content, content_en, status, change_type, summary, summary_en)
       SELECT 'privacy',
              split_part(current.version, '.', 1) || '.' ||
                (split_part(current.version, '.', 2)::int + 1),
              ${content},
              ${contentEn},
              'draft', 'minor', $1, $2
         FROM (SELECT version, content, content_en FROM legal_documents
                WHERE type = 'privacy' AND status = 'published'
                ORDER BY published_at DESC LIMIT 1) AS current
        WHERE NOT EXISTS (
          SELECT 1 FROM legal_documents WHERE type = 'privacy' AND status = 'draft')`,
      [
        SUMMARY,
        SUMMARY_EN,
        ...REPLACEMENTS_ES.flat(),
        ...REPLACEMENTS_EN.flat(),
      ],
    );
  }

  // Solo se quita el borrador si sigue siendo este (no si ya se publicó o se
  // cambió el resumen en el panel)
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM legal_documents
        WHERE type = 'privacy' AND status = 'draft' AND summary = $1`,
      [SUMMARY],
    );
  }
}
