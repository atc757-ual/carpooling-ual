// Para lo que puede fallar sin que el usuario lo note (soltar el GPS, guardar
// una preferencia, limpiar un token): el flujo sigue con `fallback`, pero el
// fallo no se pierde. Solo se calla el caso esperado: el plugin de Capacitor
// que no existe en esta plataforma (p. ej. la ubicación en segundo plano en la
// web). Cualquier otro se registra con reportError, como un error no capturado
const EXPECTED_PLUGIN_CODES = new Set(['UNIMPLEMENTED', 'UNAVAILABLE']);

export async function bestEffort<T>(task: Promise<T>, fallback: T): Promise<T> {
  try {
    return await task;
  } catch (error: unknown) {
    if (!isMissingPlugin(error)) {
      globalThis.reportError?.(error);
    }
    return fallback;
  }
}

function isMissingPlugin(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && EXPECTED_PLUGIN_CODES.has(code);
}
