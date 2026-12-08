import { MigrationInterface, QueryRunner } from 'typeorm';

// Los textos de las opciones de mascotas no decían de qué hablaban: «En
// transportín» suelto no se entendía y «Pet friendly» iba en inglés en la app
// en español (lo vio el autor en la prueba del 02/12/2026). Ahora las tres
// hablan de mascotas. Solo si siguen como se crearon: si se cambiaron desde el
// panel de administración (catálogos), se dejan
const RENAMES = [
  {
    key: 'pets-small-carrier',
    old: { es: 'En transportín', en: 'In a carrier' },
    new: { es: 'Mascota en transportín', en: 'Pets in a carrier' },
  },
  {
    key: 'pets-pet-friendly',
    old: { es: 'Pet friendly', en: 'Pet friendly' },
    new: { es: 'Se admiten mascotas', en: 'Pets welcome' },
  },
] as const;

type Names = { es: string; en: string };

export class RenamePetPreferenceOptions1803200000000 implements MigrationInterface {
  name = 'RenamePetPreferenceOptions1803200000000';

  // Cada opción es una fila distinta: no dependen unas de otras
  public async up(queryRunner: QueryRunner): Promise<void> {
    await Promise.all(
      RENAMES.map((option) =>
        this.rename(queryRunner, option.key, option.old, option.new),
      ),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await Promise.all(
      RENAMES.map((option) =>
        this.rename(queryRunner, option.key, option.new, option.old),
      ),
    );
  }

  // Cada idioma por separado: si solo se cambió uno desde el panel, el otro sí
  private async rename(
    queryRunner: QueryRunner,
    key: string,
    from: Names,
    to: Names,
  ): Promise<void> {
    await queryRunner.query(
      `UPDATE travel_preference_options SET name = $1, updated_at = now()
        WHERE key = $2 AND name = $3`,
      [to.es, key, from.es],
    );
    await queryRunner.query(
      `UPDATE travel_preference_options SET name_en = $1, updated_at = now()
        WHERE key = $2 AND name_en = $3`,
      [to.en, key, from.en],
    );
  }
}
