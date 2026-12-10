import {
  TwinSuggestion,
  TwinSuggestionStatus,
} from '../../../../core/models/admin-twin-suggestion.model';

const SETTING_LABELS: Record<TwinSuggestion['rule'], string> = {
  delay_threshold: 'Aviso de retraso del conductor',
  time_window: 'Margen horario de la simulación diaria',
};

export const SUGGESTION_STATUS_LABELS: Record<TwinSuggestionStatus, string> = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  dismissed: 'Descartada',
  expired: 'Caducada',
};

const DATE_TIME = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export interface SuggestionView {
  suggestion: TwinSuggestion;
  title: string;
  // Dónde se aplica: la app real o solo la simulación diaria
  scope: string;
  change: string;
  status: string;
  decided: string | null;
  isRealApp: boolean;
}

// «5 min → 7 min»
function valueOf(value: number): string {
  return `${value} min`;
}

export function suggestionView(suggestion: TwinSuggestion): SuggestionView {
  const isRealApp = suggestion.target === 'platform';
  return {
    suggestion,
    title: SETTING_LABELS[suggestion.rule],
    scope: isRealApp ? 'Cambia la app real' : 'Solo la simulación diaria',
    change: `${valueOf(suggestion.currentValue)} → ${valueOf(suggestion.proposedValue)}`,
    status: SUGGESTION_STATUS_LABELS[suggestion.status],
    decided: suggestion.decidedAt ? DATE_TIME.format(new Date(suggestion.decidedAt)) : null,
    isRealApp,
  };
}
