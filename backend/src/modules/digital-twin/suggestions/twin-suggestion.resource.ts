import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../shared/pagination/pagination-query.dto';
import { SUGGESTION_RULES, type SuggestionRule } from './suggestion-rules';
import type { TwinSuggestion } from './twin-suggestion.entity';
import {
  TWIN_SUGGESTION_STATUSES,
  type TwinSuggestionStatus,
} from './twin-suggestion-status';

export class ListTwinSuggestionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TWIN_SUGGESTION_STATUSES })
  @IsOptional()
  @IsIn(TWIN_SUGGESTION_STATUSES)
  status?: TwinSuggestionStatus;
}

class SuggestionEvidenceResource {
  @ApiProperty({ type: [String], example: ['2026-12-09', '2026-12-04'] })
  days: string[];

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    example: { alerts: 48, stayed: 33 },
  })
  figures: Record<string, number>;

  @ApiProperty({
    example:
      'En 6 días, el 69 % de los 48 pasajeros avisados subió igual: el aviso llega pronto. Sale de la simulación diaria (sintética).',
  })
  text: string;
}

// Un cambio que propone el gemelo, con su evidencia de la simulación diaria
export class TwinSuggestionResource {
  @ApiProperty({ enum: ['TwinSuggestion'] })
  '@type': 'TwinSuggestion';

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: SUGGESTION_RULES })
  rule: SuggestionRule;

  @ApiProperty({
    enum: ['platform', 'simulation'],
    description:
      'platform: a real setting of the app; simulation: only the daily simulation',
  })
  target: 'platform' | 'simulation';

  @ApiProperty({ example: 'delayThresholdMin' })
  settingName: string;

  @ApiProperty({ example: 5 })
  currentValue: number;

  @ApiProperty({ example: 7 })
  proposedValue: number;

  @ApiProperty({ type: SuggestionEvidenceResource })
  evidence: SuggestionEvidenceResource;

  @ApiProperty({ enum: TWIN_SUGGESTION_STATUSES })
  status: TwinSuggestionStatus;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  decidedBy: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decidedAt: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export function toTwinSuggestionResource(
  suggestion: TwinSuggestion,
): TwinSuggestionResource {
  return {
    '@type': 'TwinSuggestion',
    id: suggestion.id,
    rule: suggestion.rule,
    target: suggestion.target,
    settingName: suggestion.settingName,
    currentValue: suggestion.currentValue,
    proposedValue: suggestion.proposedValue,
    evidence: suggestion.evidence,
    status: suggestion.status,
    decidedBy: suggestion.decidedBy,
    decidedAt: suggestion.decidedAt?.toISOString() ?? null,
    createdAt: suggestion.createdAt.toISOString(),
  };
}
