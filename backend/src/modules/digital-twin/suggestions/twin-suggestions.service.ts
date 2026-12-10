import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { EventsService } from '../../../events/events.service';
import type { Page, PageRequest } from '../../../shared/pagination/page';
import { SettingsService } from '../../settings/settings.service';
import { DailyEvidenceService } from '../../simulation/daily/daily-evidence.service';
import { DailySimulationService } from '../../simulation/daily/daily-simulation.service';
import { evaluateRules, type SuggestionDraft } from './suggestion-rules';
import { TwinSuggestion } from './twin-suggestion.entity';
import {
  TwinSuggestionNotFoundError,
  TwinSuggestionNotPendingError,
} from './twin-suggestion.errors';
import {
  canTransition,
  type TwinSuggestionStatus,
} from './twin-suggestion-status';

// Días de la simulación diaria que leen las reglas
export const SUGGESTION_WINDOW_DAYS = 14;

type Decision = Extract<TwinSuggestionStatus, 'accepted' | 'dismissed'>;

function isSameProposal(
  suggestion: TwinSuggestion,
  draft: SuggestionDraft,
): boolean {
  return (
    suggestion.currentValue === draft.currentValue &&
    suggestion.proposedValue === draft.proposedValue
  );
}

// Sugerencias del gemelo con persona en el bucle: las reglas proponen
// cambios con su evidencia tras cada pasada de la simulación diaria, y nada
// se aplica hasta que un administrador lo acepta (entonces cambia el ajuste,
// como si lo hiciera desde Ajustes, y queda su evento)
@Injectable()
export class TwinSuggestionsService implements OnModuleInit {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(TwinSuggestion)
    private readonly suggestionsRepository: Repository<TwinSuggestion>,
    private readonly evidence: DailyEvidenceService,
    private readonly dailySimulation: DailySimulationService,
    private readonly settingsService: SettingsService,
    private readonly eventsService: EventsService,
  ) {}

  onModuleInit(): void {
    this.dailySimulation.onDaysSimulated(async () => {
      await this.refresh();
    });
  }

  // Crea las que proponen hoy las reglas y caduca las pendientes que ya no
  // proponen (o proponen otra cosa). Devuelve cuántas ha creado
  async refresh(): Promise<number> {
    const days = await this.evidence.recentDays(SUGGESTION_WINDOW_DAYS);
    const settings = await this.settingsService.get();
    const drafts = evaluateRules(days, settings);
    return this.dataSource.transaction(async (manager) => {
      const pending = await manager.find(TwinSuggestion, {
        where: { status: 'pending' },
        lock: { mode: 'pessimistic_write' },
      });
      const stale = pending.filter((suggestion) => {
        const draft = drafts.find((d) => d.rule === suggestion.rule);
        return draft === undefined || !isSameProposal(suggestion, draft);
      });
      if (stale.length > 0) {
        await manager.update(
          TwinSuggestion,
          stale.map((suggestion) => suggestion.id),
          { status: 'expired', decidedAt: new Date() },
        );
      }
      const kept = new Set(
        pending.filter((s) => !stale.includes(s)).map((s) => s.rule),
      );
      const fresh = drafts.filter((draft) => !kept.has(draft.rule));
      if (fresh.length > 0) {
        await manager.insert(TwinSuggestion, fresh);
      }
      return fresh.length;
    });
  }

  // Las sugerencias, la más reciente primero (con un estado, solo esas)
  async list(
    page: PageRequest,
    status?: TwinSuggestionStatus,
  ): Promise<Page<TwinSuggestion>> {
    const [items, total] = await this.suggestionsRepository.findAndCount({
      where: status === undefined ? {} : { status },
      order: { createdAt: 'DESC', id: 'ASC' },
      skip: page.offset,
      take: page.limit,
    });
    return { items, total };
  }

  // Aplica el cambio con SettingsService, como si lo hiciera el
  // administrador desde Ajustes, en la misma transacción que su evento
  accept(id: string, adminId: string): Promise<TwinSuggestion> {
    return this.decide(id, {
      adminId,
      decision: 'accepted',
      apply: (manager, suggestion) =>
        this.settingsService.updateWithin(manager, {
          adminId,
          change: { [suggestion.settingName]: suggestion.proposedValue },
        }),
    });
  }

  dismiss(id: string, adminId: string): Promise<TwinSuggestion> {
    return this.decide(id, { adminId, decision: 'dismissed' });
  }

  private decide(
    id: string,
    {
      adminId,
      decision,
      apply,
    }: {
      adminId: string;
      decision: Decision;
      apply?: (
        manager: EntityManager,
        suggestion: TwinSuggestion,
      ) => Promise<void>;
    },
  ): Promise<TwinSuggestion> {
    return this.dataSource.transaction(async (manager) => {
      const suggestion = await manager.findOne(TwinSuggestion, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (suggestion === null) throw new TwinSuggestionNotFoundError(id);
      if (!canTransition(suggestion.status, decision)) {
        throw new TwinSuggestionNotPendingError(id);
      }
      await apply?.(manager, suggestion);
      Object.assign(suggestion, {
        status: decision,
        decidedBy: adminId,
        decidedAt: new Date(),
      });
      await manager.save(suggestion);
      await this.eventsService.record(manager, {
        type: `twin_suggestion.${decision}`,
        sourceEntityId: suggestion.id,
        payload: {
          rule: suggestion.rule,
          target: suggestion.target,
          settingName: suggestion.settingName,
          currentValue: suggestion.currentValue,
          proposedValue: suggestion.proposedValue,
          status: suggestion.status,
          decidedBy: adminId,
        },
      });
      return suggestion;
    });
  }
}
