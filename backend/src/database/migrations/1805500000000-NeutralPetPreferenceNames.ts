import { MigrationInterface, QueryRunner } from 'typeorm';

// Las preferencias valen para quien conduce y para quien va de pasajero, así
// que se escriben neutras, como Fumar («No se fuma», «Se puede fumar»):
// «Se admiten mascotas» sonaba a conductor y «Sin mascotas» no decía si era
// no llevar o no aceptar (lo pidió el autor el 20/12/2026). Solo si siguen
// como estaban: si se cambiaron desde el panel de administración, se dejan
const RENAMES = [
  {
    key: 'pets-none',
    old: { es: 'Sin mascotas', en: 'No pets' },
    new: { es: 'Mejor sin mascotas', en: 'Rather no pets' },
  },
  {
    key: 'pets-small-carrier',
    old: { es: 'Mascota en transportín', en: 'Pets in a carrier' },
    new: { es: 'En transportín', en: 'In a carrier' },
  },
  {
    key: 'pets-pet-friendly',
    old: { es: 'Se admiten mascotas', en: 'Pets welcome' },
    new: { es: 'Mascotas bienvenidas', en: 'Pets welcome' },
  },
] as const;

type Names = { es: string; en: string };

export class NeutralPetPreferenceNames1805500000000 implements MigrationInterface {
  name = 'NeutralPetPreferenceNames1805500000000';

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
