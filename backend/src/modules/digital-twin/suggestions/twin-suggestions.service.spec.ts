import type { DataSource, Repository } from 'typeorm';
import type { EventsService } from '../../../events/events.service';
import type { SettingsService } from '../../settings/settings.service';
import type {
  DailyDayEvidence,
  DailyEvidenceService,
} from '../../simulation/daily/daily-evidence.service';
import type { DailySimulationService } from '../../simulation/daily/daily-simulation.service';
import type { TwinSuggestion } from './twin-suggestion.entity';
import { TwinSuggestionsService } from './twin-suggestions.service';

// Cinco días en los que casi todos los avisados subieron igual: la regla del
// umbral propone pasar de 5 a 7 min
const RAISE_DAYS: DailyDayEvidence[] = Array.from({ length: 5 }, (_, i) => ({
  date: `2026-12-0${i + 2}`,
  delayThresholdMin: 5,
  timeWindowMin: 15,
  alerts: 10,
  left: 1,
  stranded: 0,
  delayedPassengers: 0,
  nearThresholdPassengers: 0,
  unmatchedByReason: { no_seats: 10, out_of_window: 0, no_driver: 10 },
}));

function pendingOf(
  rule: TwinSuggestion['rule'],
  proposedValue: number,
): TwinSuggestion {
  return {
    id: `s-${rule}`,
    rule,
    currentValue: 5,
    proposedValue,
    status: 'pending',
  } as TwinSuggestion;
}

describe('TwinSuggestionsService.refresh', () => {
  let manager: { find: jest.Mock; update: jest.Mock; insert: jest.Mock };
  let evidence: { recentDays: jest.Mock };
  let listener: (() => Promise<void>) | null;
  let service: TwinSuggestionsService;

  beforeEach(() => {
    manager = {
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue(undefined),
      insert: jest.fn().mockResolvedValue(undefined),
    };
    evidence = { recentDays: jest.fn().mockResolvedValue(RAISE_DAYS) };
    listener = null;
    const dataSource = {
      transaction: (work: (m: typeof manager) => Promise<number>) =>
        work(manager),
    } as unknown as DataSource;
    service = new TwinSuggestionsService(
      dataSource,
      {} as Repository<TwinSuggestion>,
      evidence as unknown as DailyEvidenceService,
      {
        onDaysSimulated: (fn: () => Promise<void>) => {
          listener = fn;
        },
      } as unknown as DailySimulationService,
      {
        get: jest.fn().mockResolvedValue({ delayThresholdMin: 5 }),
      } as unknown as SettingsService,
      {} as EventsService,
    );
  });

  it('creates what the rules propose after each new simulated day', async () => {
    service.onModuleInit();
    await listener?.();

    expect(evidence.recentDays).toHaveBeenCalledWith(14);
    expect(manager.insert).toHaveBeenCalledWith(expect.anything(), [
      expect.objectContaining({ rule: 'delay_threshold', proposedValue: 7 }),
    ]);
  });

  it('keeps a pending suggestion that the rule still proposes', async () => {
    manager.find.mockResolvedValue([pendingOf('delay_threshold', 7)]);

    await expect(service.refresh()).resolves.toBe(0);

    expect(manager.update).not.toHaveBeenCalled();
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it('expires the pending ones the rules no longer propose, or propose otherwise', async () => {
    manager.find.mockResolvedValue([
      pendingOf('delay_threshold', 9),
      pendingOf('time_window', 25),
    ]);

    await expect(service.refresh()).resolves.toBe(1);

    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      ['s-delay_threshold', 's-time_window'],
      expect.objectContaining({ status: 'expired' }),
    );
    expect(manager.insert).toHaveBeenCalledWith(expect.anything(), [
      expect.objectContaining({ rule: 'delay_threshold', proposedValue: 7 }),
    ]);
  });
});
