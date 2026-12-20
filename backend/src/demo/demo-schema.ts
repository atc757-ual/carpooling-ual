// Comprueba que la base de la demo se creó con las mismas migraciones que el
// código que va a usarla. Funciones puras: la lectura está en demo-serve.

export interface MigrationDifferences {
  // Están en el código, pero no en la base (base más antigua)
  missing: string[];
  // Están en la base, pero no en el código (base de una rama más nueva)
  extra: string[];
}

export function compareMigrations(
  applied: readonly string[],
  expected: readonly string[],
): MigrationDifferences {
  const appliedNames = new Set(applied);
  const expectedNames = new Set(expected);
  return {
    missing: expected.filter((name) => !appliedNames.has(name)),
    extra: applied.filter((name) => !expectedNames.has(name)),
  };
}

// El mensaje para quien arranca la demo, o null si la base sirve
export function demoSchemaError({
  missing,
  extra,
}: MigrationDifferences): string | null {
  if (missing.length === 0 && extra.length === 0) {
    return null;
  }
  const lines = [
    'La base de la demo no se creó con las migraciones de esta copia del código.',
  ];
  if (missing.length > 0) {
    lines.push(`Faltan en la base (${missing.length}): ${missing.join(', ')}`);
  }
  if (extra.length > 0) {
    lines.push(`Sobran en la base (${extra.length}): ${extra.join(', ')}`);
  }
  lines.push('Ejecuta npm run demo:setup desde esta copia.');
  return lines.join('\n');
}
