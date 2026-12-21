import { ValueTransformer } from 'typeorm';

// PostgreSQL devuelve las columnas numeric y bigint como texto ("4.80", "1024")
// para no perder precisión. Para valores que caben en un number (valoraciones,
// distancias, la secuencia de events) este transformador lo convierte al leer
// de la base de datos y respeta null.
export const numericTransformer: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};
