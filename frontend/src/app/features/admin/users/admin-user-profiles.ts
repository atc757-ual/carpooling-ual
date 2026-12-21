import { AdminUserDetail } from '../../../core/models/admin-user.model';
import { Profile, User } from '../../../core/models/user.model';
import { ratingLabel } from './admin-user-detail-labels';
import { PROFILE_LABELS } from './admin-user-labels';

export interface ProfileRow {
  profile: Profile;
  label: string;
  // Si la cuenta tiene el perfil (activo o no)
  hasProfile: boolean;
  isActive: boolean;
  rating: string | null;
  // «Activo», «Desactivado» o «No lo tiene»
  stateText: string;
  actionText: string;
  // Si quien mira puede cambiarlo (el backend rechaza lo demás: no se ofrece)
  canChange: boolean;
  // Su propio perfil de administrador: nadie se lo quita a sí mismo
  isOwnAdmin: boolean;
}

// El administrador que mira la ficha
export type Viewer = Pick<User, 'id' | 'isPrincipalAdmin'>;

function isAdmin(detail: AdminUserDetail): boolean {
  return detail.profiles.some(({ profile, isActive }) => profile === 'admin' && isActive);
}

// A otro administrador solo lo gestiona el principal; a los demás usuarios y a
// sí mismo, cualquiera
export function canManage(detail: AdminUserDetail, viewer: Viewer | null): boolean {
  return viewer?.isPrincipalAdmin === true || viewer?.id === detail.id || !isAdmin(detail);
}

// Si ha perdido el móvil y los códigos de recuperación. El principal no
// restablece el suyo: lo cambia en Seguridad con un código
export function canResetTotp(detail: AdminUserDetail, viewer: Viewer | null): boolean {
  return detail.isTotpEnabled && viewer?.isPrincipalAdmin === true && viewer.id !== detail.id;
}

// Por qué faltan acciones en la ficha, o null si están todas
export function permissionNote(detail: AdminUserDetail, viewer: Viewer | null): string | null {
  if (viewer?.isPrincipalAdmin || viewer?.id === detail.id) {
    return null;
  }
  if (detail.isPrincipalAdmin) {
    return 'Es el administrador principal: los demás administradores no pueden cambiar su cuenta.';
  }
  return isAdmin(detail)
    ? 'Solo el administrador principal puede cambiar los perfiles o el acceso de otro administrador.'
    : 'Solo el administrador principal puede dar el perfil de administrador.';
}

// Textos de la acción: el que no tiene un perfil lo recibe («Conceder»); el
// de administrador se retira y los demás se inhabilitan o se habilitan
const ACTION_TEXTS = {
  admin: { active: 'Revocar', inactive: 'Conceder' },
  other: { active: 'Inhabilitar', inactive: 'Habilitar' },
} as const;
const GRANT_TEXT = 'Conceder';

function stateTextFor(hasProfile: boolean, isActive: boolean): string {
  if (isActive) {
    return 'Activo';
  }
  return hasProfile ? 'Desactivado' : 'No lo tiene';
}

function actionTextFor(profile: Profile, hasProfile: boolean, isActive: boolean): string {
  if (!hasProfile) {
    return GRANT_TEXT;
  }
  const texts = profile === 'admin' ? ACTION_TEXTS.admin : ACTION_TEXTS.other;
  return isActive ? texts.active : texts.inactive;
}

// Lo que se puede hacer con cada perfil: concederlo si no lo tiene, habilitar
// o inhabilitar los de conductor y pasajero y, el administrador principal, dar
// o quitar el de administrador (salvo el propio)
export function profileRows(detail: AdminUserDetail, viewer: Viewer | null): ProfileRow[] {
  const isOwn = detail.id === viewer?.id;
  const byProfile = new Map(detail.profiles.map((status) => [status.profile, status]));
  return (['driver', 'passenger', 'admin'] as const).map((profile) => {
    const hasProfile = byProfile.has(profile);
    const isActive = byProfile.get(profile)?.isActive ?? false;
    return {
      profile,
      label: PROFILE_LABELS[profile],
      hasProfile,
      isActive,
      rating: profile === 'admin' ? null : ratingLabel(detail.ratings[profile]),
      stateText: stateTextFor(hasProfile, isActive),
      actionText: actionTextFor(profile, hasProfile, isActive),
      canChange:
        profile === 'admin'
          ? !isOwn && viewer?.isPrincipalAdmin === true
          : canManage(detail, viewer),
      isOwnAdmin: profile === 'admin' && isOwn,
    };
  });
}

// Texto de la confirmación de un cambio de perfil
export function profileMessage(row: ProfileRow, name: string): string {
  const isActive = !row.isActive;
  if (row.profile === 'admin') {
    return isActive
      ? `${name} podrá entrar en el panel de administración.`
      : `${name} dejará de tener acceso al panel de administración.`;
  }
  if (!row.hasProfile) {
    return row.profile === 'driver'
      ? `${name} podrá usar la app como conductor. Para publicar viajes tendrá que aceptar la declaración del conductor y registrar su vehículo.`
      : `${name} podrá usar la app como pasajero y pedir plaza en los viajes.`;
  }
  return isActive
    ? `${name} podrá volver a usar este perfil.`
    : `${name} no podrá usar este perfil y se cerrarán sus sesiones abiertas.`;
}

// Aviso al terminar: «Perfil de conductor concedido», «habilitado»…
export function profileToast(row: ProfileRow): string {
  const label = row.label.toLowerCase();
  if (!row.hasProfile) {
    return `Perfil de ${label} concedido.`;
  }
  if (row.profile === 'admin') {
    return `Perfil de ${label} ${row.isActive ? 'revocado' : 'concedido'}.`;
  }
  return `Perfil de ${label} ${row.isActive ? 'inhabilitado' : 'habilitado'}.`;
}
