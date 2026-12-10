import { TwinSuggestion } from '../../../../core/models/admin-twin-suggestion.model';

// Sugerencias de ejemplo para los specs
export function suggestionOf(overrides: Partial<TwinSuggestion> = {}): TwinSuggestion {
  return {
    id: 's-delay',
    rule: 'delay_threshold',
    target: 'platform',
    settingName: 'delayThresholdMin',
    currentValue: 5,
    proposedValue: 7,
    evidence: {
      days: ['2026-12-09'],
      figures: { alerts: 48, stayed: 33 },
      text: 'En 5 días, el 69 % de los 48 pasajeros avisados subió igual. Sale de la simulación diaria (sintética).',
    },
    status: 'pending',
    decidedBy: null,
    decidedAt: null,
    createdAt: '2026-12-10T08:00:00.000Z',
    ...overrides,
  };
}

export const WINDOW_DISMISSED = suggestionOf({
  id: 's-window',
  rule: 'time_window',
  target: 'simulation',
  settingName: 'dailySimulationTimeWindowMin',
  currentValue: 15,
  proposedValue: 25,
  status: 'dismissed',
  decidedAt: '2026-12-10T09:30:00.000Z',
});
