import {
  canTransition,
  TWIN_SUGGESTION_STATUSES,
  type TwinSuggestionStatus,
} from './twin-suggestion-status';

// Las 16 combinaciones (RNF-10): solo una pendiente se decide o caduca
const ALLOWED = new Set([
  'pending>accepted',
  'pending>dismissed',
  'pending>expired',
]);

describe('twin suggestion status', () => {
  const pairs = TWIN_SUGGESTION_STATUSES.flatMap((from) =>
    TWIN_SUGGESTION_STATUSES.map(
      (to) => [from, to] as [TwinSuggestionStatus, TwinSuggestionStatus],
    ),
  );

  it.each(pairs)('%s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(ALLOWED.has(`${from}>${to}`));
  });
});
