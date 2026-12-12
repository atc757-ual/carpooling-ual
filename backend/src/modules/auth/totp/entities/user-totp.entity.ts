import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

// Tabla user_totp: el doble factor de un administrador (una fila por cuenta).
// Pertenece al módulo auth, como refresh_tokens
@Entity('user_totp')
export class UserTotp {
  // Solo el id, sin relación con User (fronteras entre módulos); la clave
  // foránea con ON DELETE CASCADE está en la base de datos
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  // Cifrado (TotpSecretsService); nunca en claro
  @Column({ name: 'secret_encrypted', type: 'text' })
  secretEncrypted: string;

  // null: se ha mostrado el QR pero no se ha confirmado con un código; hasta
  // entonces no se pide al entrar
  @Column({ name: 'enabled_at', type: 'timestamptz', nullable: true })
  enabledAt: Date | null;

  // Paso de 30 s del último código usado: ninguno vale dos veces
  @Column({ name: 'last_used_step', type: 'integer', nullable: true })
  lastUsedStep: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
