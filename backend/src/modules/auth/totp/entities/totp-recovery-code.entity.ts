import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

// Tabla totp_recovery_codes: los códigos para entrar sin el móvil. Cada uno
// sirve una vez
@Entity('totp_recovery_codes')
export class TotpRecoveryCode {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  // HMAC-SHA256 en hexadecimal (64 caracteres); nunca en claro
  @Column({ name: 'code_hash', type: 'char', length: 64 })
  codeHash: string;

  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt: Date | null;
}
