import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  SUGGESTION_RULES,
  type SuggestionDraft,
  type SuggestionRule,
  type SuggestionTarget,
} from './suggestion-rules';
import {
  TWIN_SUGGESTION_STATUSES,
  type TwinSuggestionStatus,
} from './twin-suggestion-status';

// Un cambio que propone el gemelo con su evidencia (de la simulación diaria,
// sintética) y que un administrador acepta o descarta. Como mucho una
// pendiente por regla
@Entity('twin_suggestions')
export class TwinSuggestion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'enum',
    enum: SUGGESTION_RULES,
    enumName: 'twin_suggestion_rule',
  })
  rule: SuggestionRule;

  @Column({ type: 'varchar', length: 20 })
  target: SuggestionTarget;

  @Column({ name: 'setting_name', type: 'varchar', length: 60 })
  settingName: SuggestionDraft['settingName'];

  @Column({ name: 'current_value', type: 'jsonb' })
  currentValue: number;

  @Column({ name: 'proposed_value', type: 'jsonb' })
  proposedValue: number;

  @Column({ type: 'jsonb' })
  evidence: SuggestionDraft['evidence'];

  @Column({
    type: 'enum',
    enum: TWIN_SUGGESTION_STATUSES,
    enumName: 'twin_suggestion_status',
    default: 'pending',
  })
  status: TwinSuggestionStatus;

  // Quién la decidió (NULL si su cuenta ya no existe o si caducó)
  @Column({ name: 'decided_by', type: 'uuid', nullable: true })
  decidedBy: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
