import { MigrationInterface, QueryRunner } from 'typeorm';

// Borrador de la Política de privacidad 1.5 (cambio menor), decidido con el
// autor el 06/12/2026. Copia la vigente (1.4) con un apartado nuevo, antes de
// «Quién los ve»: la entrada con huella de la app Android. La huella la
// comprueba el móvil y nunca llega a la plataforma (no hay tratamiento de
// datos biométricos, art. 9 del RGPD), pero el correo y la contraseña quedan
// cifrados en el dispositivo: se explica por transparencia.
// Se crea solo si no hay ya un borrador; su versión es la siguiente menor a
// la vigente. El apartado se inserta solo si encuentra el título de «Quién los
// ve»: si se editó desde el panel, el texto no se toca
const SUMMARY =
  'Explicamos la entrada con huella de la app Android: tu huella nunca sale de tu móvil.';

const SUMMARY_EN =
  'We explain fingerprint sign-in in the Android app: your fingerprint never leaves your phone.';

const FINGERPRINT_SECTION =
  '<h2>Entrar con huella (app Android)</h2>\n<p>\n' +
  '  Es opcional y solo está en la app Android. Tu huella la comprueba tu móvil: la app nunca la\n' +
  '  recibe ni la guarda, y a nosotros no nos llega. Si la activas, tu correo y tu contraseña se\n' +
  '  guardan cifrados en tu dispositivo, protegidos por una clave que solo se usa cuando el móvil\n' +
  '  reconoce tu huella, para que puedas entrar sin escribirlos aunque hayas cerrado la sesión.\n' +
  '</p>\n<p>\n' +
  '  Se borran del dispositivo cuando desactivas la huella en <strong>Mi perfil</strong>, cuando la\n' +
  '  contraseña guardada deja de valer (por ejemplo, si la cambias o eliminas la cuenta) y al\n' +
  '  desinstalar la app.\n' +
  '</p>\n\n';

const FINGERPRINT_SECTION_EN =
  '<h2>Fingerprint sign-in (Android app)</h2>\n<p>\n' +
  '  It is optional and only available in the Android app. Your fingerprint is checked by your\n' +
  '  phone: the app never receives or stores it, and it never reaches us. If you turn it on, your\n' +
  '  email and password are stored encrypted on your device, protected by a key that is only used\n' +
  '  when your phone recognises your fingerprint, so you can sign in without typing them even after\n' +
  '  signing out.\n' +
  '</p>\n<p>\n' +
  '  They are removed from the device when you turn fingerprint sign-in off in <strong>My\n' +
  '  profile</strong>, when the stored password stops working (for example, if you change it or delete\n' +
  '  your account) and when you uninstall the app.\n' +
  '</p>\n\n';

const ANCHOR = '<h2>Quién los ve</h2>';
const ANCHOR_EN = '<h2>Who sees it</h2>';

export class AddPrivacyPolicy15Draft1803500000000 implements MigrationInterface {
  name = 'AddPrivacyPolicy15Draft1803500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO legal_documents
              (type, version, content, content_en, status, change_type, summary, summary_en)
       SELECT 'privacy',
              split_part(current.version, '.', 1) || '.' ||
                (split_part(current.version, '.', 2)::int + 1),
              replace(current.content, $3, $4 || $3),
              replace(current.content_en, $5, $6 || $5),
              'draft', 'minor', $1, $2
         FROM (SELECT version, content, content_en FROM legal_documents
                WHERE type = 'privacy' AND status = 'published'
                ORDER BY published_at DESC LIMIT 1) AS current
        WHERE NOT EXISTS (
          SELECT 1 FROM legal_documents WHERE type = 'privacy' AND status = 'draft')`,
      [
        SUMMARY,
        SUMMARY_EN,
        ANCHOR,
        FINGERPRINT_SECTION,
        ANCHOR_EN,
        FINGERPRINT_SECTION_EN,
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
