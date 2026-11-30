import { MigrationInterface, QueryRunner } from 'typeorm';

// Borrador de la Política de privacidad 1.4 (cambio menor), pendiente de
// revisar antes de publicarlo desde el panel. Copia la vigente (1.3) con
// «Descargar mis datos» (#484, #485): el acceso y la portabilidad (RGPD, arts.
// 15 y 20) se ejercen desde Mi perfil, sin escribir a soporte, y el resumen
// del principio dice que los datos se pueden descargar.
// Se crea solo si no hay ya un borrador; su versión es la siguiente menor a
// la vigente. Cada cambio se aplica solo si encuentra el texto de la 1.3: si
// se editó desde el panel, ese no se toca
const SUMMARY =
  'Ya puedes descargar una copia de todos tus datos desde Mi perfil, con «Descargar mis datos».';

const SUMMARY_EN =
  'You can now download a copy of all your data from My profile, with "Download my data".';

const EDITS: readonly (readonly [string, string])[] = [
  [
    '  <li>Puedes pedir verlos, corregirlos o suprimirlos cuando quieras (ver «Tus derechos»).</li>',
    '  <li>Puedes descargarlos, corregirlos o suprimirlos cuando quieras (ver «Tus derechos»).</li>',
  ],
  [
    '  Tu perfil y tus preferencias los puedes corregir tú en <strong>Mi perfil</strong>. Para lo demás,\n  escríbenos desde',
    '  Tu perfil y tus preferencias los puedes corregir tú en <strong>Mi perfil</strong>. Desde ahí también\n  puedes descargar una copia de todos tus datos en un fichero JSON con «Descargar mis datos» (acceso y\n  portabilidad) y suprimirlos con «Eliminar cuenta». Para lo demás, escríbenos desde',
  ],
];

const EDITS_EN: readonly (readonly [string, string])[] = [
  [
    '  <li>You can ask to see, correct or delete it whenever you like (see "Your rights").</li>',
    '  <li>You can download, correct or delete it whenever you like (see "Your rights").</li>',
  ],
  [
    '  You can correct your profile and preferences yourself in <strong>My profile</strong>. For anything\n  else, write to us from',
    '  You can correct your profile and preferences yourself in <strong>My profile</strong>. From there\n  you can also download a copy of all your data in a JSON file with "Download my data" (access and\n  portability) and erase it with "Delete account". For anything else, write to us from',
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

export class AddPrivacyPolicy14Draft1803000000000 implements MigrationInterface {
  name = 'AddPrivacyPolicy14Draft1803000000000';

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
