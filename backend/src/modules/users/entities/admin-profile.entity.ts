import { Column, Entity, JoinColumn, OneToOne } from 'typeorm';
import type { Relation } from 'typeorm';
import { BaseProfile } from './base-profile';
import { User } from './user.entity';

// Tabla admin_profiles: perfil de administrador. No se autoactiva al
// registrarse: lo asigna el administrador principal (RF-01, RF-25)
@Entity('admin_profiles')
export class AdminProfile extends BaseProfile {
  // El principal gestiona a los demás administradores. Solo uno: lo garantiza
  // el índice uq_admin_profiles_principal (ver principal-admin.service.ts)
  @Column({ name: 'is_principal', type: 'boolean', default: false })
  isPrincipal: boolean;

  @OneToOne(() => User, (user) => user.adminProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: Relation<User>;
}
