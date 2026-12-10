// Ciclo de vida de una sugerencia del gemelo: pendiente → aceptada (un
// administrador aplica el cambio), descartada (no lo aplica) o caducada (la
// regla ya no la propone). Las tres últimas son finales
export const TWIN_SUGGESTION_STATUSES = [
  'pending',
  'accepted',
  'dismissed',
  'expired',
] as const;
export type TwinSuggestionStatus = (typeof TWIN_SUGGESTION_STATUSES)[number];

const TRANSITIONS: Readonly<
  Record<TwinSuggestionStatus, ReadonlySet<TwinSuggestionStatus>>
> = {
  pending: new Set(['accepted', 'dismissed', 'expired']),
  accepted: new Set(),
  dismissed: new Set(),
  expired: new Set(),
};

export function canTransition(
  from: TwinSuggestionStatus,
  to: TwinSuggestionStatus,
): boolean {
  return TRANSITIONS[from].has(to);
}
