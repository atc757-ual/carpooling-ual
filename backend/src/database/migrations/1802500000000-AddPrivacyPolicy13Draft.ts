import { MigrationInterface, QueryRunner } from 'typeorm';

// Borrador de la Política de privacidad 1.3 (cambio menor), pendiente de
// revisar antes de publicarlo desde el panel. Copia la vigente (1.2) con el
// plazo del recorrido: la 1.2 dice que se borra al terminar o cancelar el
// viaje, pero las posiciones se quedaban en los eventos; desde el #469 se
// vacían en los viajes cerrados hace más de 24 h, cada noche a las 03:30, así
// que duran como mucho 48 horas. Se queda con los km recorridos.
// Se crea solo si no hay ya un borrador; su versión es la siguiente menor a
// la vigente. Cada cambio se aplica solo si encuentra el texto de la 1.2: si
// se editó desde el panel, ese no se toca
const SUMMARY =
  'Explicamos cuánto se conserva el recorrido de un viaje: como mucho 48 horas después de terminarlo, quedándonos solo con los kilómetros recorridos.';

const SUMMARY_EN =
  'We explain how long the route of a trip is kept: at most 48 hours after it ends, keeping only the distance travelled.';

const EDITS: readonly (readonly [string, string])[] = [
  [
    '  terminar o cancelar el viaje y el recorrido se borra entonces; solo se guarda a cuántos metros del\n  destino terminó.',
    '  terminar o cancelar el viaje. El recorrido se borra como mucho 48 horas después; solo se guardan a\n  cuántos metros del destino terminó y los kilómetros recorridos.',
  ],
  [
    '  Mientras tengas la cuenta. El recorrido de un viaje se borra al terminarlo o cancelarlo.',
    '  Mientras tengas la cuenta. El recorrido de un viaje se borra como mucho 48 horas después de\n  terminarlo o cancelarlo.',
  ],
];

const EDITS_EN: readonly (readonly [string, string])[] = [
  [
    '  trip ends or is cancelled, and the route is deleted then; only how many metres from the\n  destination it ended is kept.',
    '  trip ends or is cancelled. The route is deleted at most 48 hours later; only how many metres\n  from the destination it ended and the distance travelled are kept.',
  ],
  [
    '  For as long as you have the account. The route of a trip is deleted when it ends or is cancelled.',
    '  For as long as you have the account. The route of a trip is deleted at most 48 hours after it\n  ends or is cancelled.',
  ],
];

// Los reemplazos uno dentro de otro, en orden, sobre la columna; añade sus
// parámetros a la lista
function nestReplaces(
  column: string,
  edits: readonly (readonly [string, string])[],
  params: string[],
): string {
  let sql = column;
  for (const [from, to] of edits) {
    params.push(from, to);
    sql = `replace(${sql}, $${params.length - 1}, $${params.length})`;
  }
  return sql;
}

export class AddPrivacyPolicy13Draft1802500000000 implements MigrationInterface {
  name = 'AddPrivacyPolicy13Draft1802500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const params: string[] = [SUMMARY, SUMMARY_EN];
    const content = nestReplaces('current.content', EDITS, params);
    const contentEn = nestReplaces('current.content_en', EDITS_EN, params);
    await queryRunner.query(
      `INSERT INTO legal_documents
              (type, version, content, content_en, status, change_type, summary, summary_en)
       SELECT 'privacy',
              split_part(current.version, '.', 1) || '.' ||
                (split_part(current.version, '.', 2)::int + 1),
              ${content}, ${contentEn}, 'draft', 'minor', $1, $2
         FROM (SELECT version, content, content_en FROM legal_documents
                WHERE type = 'privacy' AND status = 'published'
                ORDER BY published_at DESC LIMIT 1) AS current
        WHERE NOT EXISTS (
          SELECT 1 FROM legal_documents WHERE type = 'privacy' AND status = 'draft')`,
      params,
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
