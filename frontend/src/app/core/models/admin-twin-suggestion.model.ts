// Sugerencias del gemelo (GET /api/admin/twin-suggestions): cambios que
// proponen las reglas sobre la simulación diaria (sintética) y que un
// administrador acepta o descarta

export type TwinSuggestionStatus = 'pending' | 'accepted' | 'dismissed' | 'expired';

export interface TwinSuggestion {
  id: string;
  rule: 'delay_threshold' | 'time_window';
  // platform: un ajuste real de la app; simulation: solo la simulación diaria
  target: 'platform' | 'simulation';
  settingName: string;
  currentValue: number;
  proposedValue: number;
  evidence: { days: string[]; figures: Record<string, number>; text: string };
  status: TwinSuggestionStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface TwinSuggestionPage {
  items: TwinSuggestion[];
  total: number;
}
